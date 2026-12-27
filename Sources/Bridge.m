#import "App.h"

static NSInteger ask(NSString *title, NSString *detail, NSArray<NSString *> *choices, BOOL danger) {
    NSAlert *a = [NSAlert new];
    a.messageText = title;
    a.informativeText = detail;
    for (NSString *label in choices) {
        NSButton *b = [a addButtonWithTitle:label];
        if ([label isEqual:@"取消"])
            b.keyEquivalent = @"\e";
    }
    if (danger)
        a.buttons.firstObject.hasDestructiveAction = YES;
    return [a runModal] - NSAlertFirstButtonReturn;
}
static NSArray *chooseURLs(BOOL directories) {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.canChooseDirectories = directories;
    panel.canChooseFiles = !directories;
    panel.allowsMultipleSelection = !directories;
    panel.canCreateDirectories = NO;
    panel.prompt = directories ? @"開啟資料夾" : @"開啟";
    panel.message =
        directories ? @"瀏覽專案中的程式碼、設定檔與筆記" : @"選擇文字檔，可按 ⇧⌘. 顯示隱藏檔案。";
    return [panel runModal] == NSModalResponseOK ? panel.URLs : @[];
}
static NSString *safeFilename(NSString *s) {
    NSString *name = [[[s stringByReplacingOccurrencesOfString:@"/" withString:@"-"]
        stringByReplacingOccurrencesOfString:@":"
                                  withString:@"-"]
        stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    return name.length ? name : @"未命名.md";
}
@implementation MEApp (Bridge)
- (void)updateRecent:(NSURL *)url {
    if ([self.store isNote:url])
        return;
    [self.recent removeObject:url.path];
    [self.recent insertObject:url.path atIndex:0];
    while (self.recent.count > 30)
        [self.recent removeLastObject];
    [NSUserDefaults.standardUserDefaults setObject:self.recent forKey:@"MERecentPaths"];
}
- (NSDictionary *)chooseFolder:(NSURL *)url {
    self.folder = MECanonical(url);
    [self.permitted addObject:self.folder.path];
    return @{@"path" : self.folder.path, @"name" : self.folder.lastPathComponent};
}
- (NSArray *)children:(NSURL *)dir error:(NSError **)error {
    NSString *root = self.folder.path;
    if (!root ||
        (![dir.path isEqual:root] && ![dir.path hasPrefix:[root stringByAppendingString:@"/"]])) {
        if (error)
            *error = MEError(@"請重新開啟資料夾。");
        return nil;
    }
    NSArray *keys =
        @[ NSURLIsDirectoryKey, NSURLIsSymbolicLinkKey, NSURLIsPackageKey, NSURLIsRegularFileKey ];
    NSArray *urls = [NSFileManager.defaultManager contentsOfDirectoryAtURL:dir
                                                includingPropertiesForKeys:keys
                                                                   options:0
                                                                     error:error];
    if (!urls)
        return nil;
    NSMutableArray *result = [NSMutableArray array];
    for (NSURL *url in urls) {
        NSString *name = url.lastPathComponent;
        if ([@[ @".DS_Store", @".git", @".svn", @".hg" ] containsObject:name])
            continue;
        NSDictionary *values = [url resourceValuesForKeys:keys error:NULL];
        if ([values[NSURLIsSymbolicLinkKey] boolValue] || [values[NSURLIsPackageKey] boolValue])
            continue;
        BOOL isDir = [values[NSURLIsDirectoryKey] boolValue];
        if (!isDir && ![values[NSURLIsRegularFileKey] boolValue])
            continue;
        [self.permitted addObject:url.path];
        [result addObject:@{@"path" : url.path, @"name" : name, @"dir" : @(isDir)}];
    }
    [result sortUsingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
        if (![a[@"dir"] isEqual:b[@"dir"]])
            return [b[@"dir"] compare:a[@"dir"]];
        return [a[@"name"] localizedStandardCompare:b[@"name"]];
    }];
    return result;
}
- (id)openPath:(NSURL *)url force:(BOOL)force error:(NSError **)error {
    if (![self.permitted containsObject:url.path] && ![self.store isNote:url]) {
        if (error)
            *error = MEError(@"請從「開啟」選擇這個檔案。");
        return nil;
    }
    MEFile *file = self.opened[url.path];
    if (!file || force) {
        file = [MEFile read:url error:error];
        if (!file)
            return nil;
        file.note = [self.store isNote:url];
        self.opened[url.path] = file;
    }
    [self updateRecent:url];
    return file.payload;
}
- (id)saveMessage:(NSDictionary *)m url:(NSURL *)url error:(NSError **)error {
    MEFile *existing = url ? self.opened[url.path] : nil;
    if (url && !existing) {
        if (error)
            *error = MEError(@"檔案尚未開啟。");
        return nil;
    }
    BOOL as = [m[@"as"] boolValue];
    BOOL newNote = [m[@"newNote"] boolValue];
    NSString *content = m[@"content"];
    if (![content isKindOfClass:NSString.class])
        return nil;
    NSURL *dest = url;
    if (newNote) {
        dest = [self.store newNoteURL];
    } else if (!dest || as) {
        NSSavePanel *panel = [NSSavePanel savePanel];
        panel.canCreateDirectories = YES;
        panel.nameFieldStringValue = safeFilename(m[@"name"] ?: url.lastPathComponent);
        if (url && !existing.note)
            panel.directoryURL = url.URLByDeletingLastPathComponent;
        else if (self.folder)
            panel.directoryURL = self.folder;
        panel.extensionHidden = NO;
        panel.canSelectHiddenExtension = YES;
        if ([panel runModal] != NSModalResponseOK)
            return NSNull.null;
        dest = MECanonical(panel.URL);
        if (![dest.path isEqual:url.path] && self.opened[dest.path]) {
            if (error)
                *error = MEError(@"目標檔案已在另一個分頁中開啟，請使用其他檔名。");
            return nil;
        }
    }
    if (existing && [dest.path isEqual:existing.url.path] && existing.changedOutside) {
        if (existing.note && !as) {
            dest = [self.store newNoteURL];
        } else if (ask(@"磁碟上的檔案已變更",
                       [NSString
                           stringWithFormat:
                               @"「%@」可能已被其他程式修改或移動。可先取消，再另存新檔保留兩份內容。",
                               url.lastPathComponent],
                       @[ @"取消", @"仍要覆寫" ], NO) != 1)
            return NSNull.null;
    }
    if ([existing.ending isEqual:@"Mixed"] && ![existing.content isEqual:content]) {
        if (ask(@"檔案含有多種換行符號", @"這次儲存會把換行符號統一為 LF。", @[ @"統一並儲存", @"取消" ],
                NO) != 0)
            return NSNull.null;
    }
    MEFile *file = existing ?: [MEFile new];
    BOOL wasNote = file.note;
    file.note = [self.store isNote:dest];
    if (![file save:content to:dest error:error]) {
        file.note = wasNote;
        return nil;
    }
    if (url && ![url.path isEqual:dest.path])
        [self.opened removeObjectForKey:url.path];
    self.opened[dest.path] = file;
    [self.permitted addObject:dest.path];
    [self updateRecent:dest];
    return file.metadata;
}
- (id)dispatchMessage:(NSDictionary *)m error:(NSError **)error {
    NSString *op = m[@"op"], *path = m[@"path"];
    NSURL *url = [path isKindOfClass:NSString.class] && path.length
                     ? MECanonical([NSURL fileURLWithPath:path])
                     : nil;
    if ([op isEqual:@"init"]) {
        [self.permitted addObjectsFromArray:self.recent];
        NSArray *rec = [self.store recoveries];
        BOOL welcome = ![NSUserDefaults.standardUserDefaults boolForKey:@"DidWelcome"] &&
                       !self.queue.count && !rec.count;
        [NSUserDefaults.standardUserDefaults setBool:YES forKey:@"DidWelcome"];
        return @{
            @"prefs" : self.preferences,
            @"hotkey" : @(self.registeredKey),
            @"recent" : self.recent,
            @"recovery" : rec,
            @"welcome" : @(welcome),
            @"pending" : @(self.queue.count)
        };
    }
    if ([op isEqual:@"ready"]) {
        self.ready = YES;
        NSArray *queued = self.queue.copy;
        [self.queue removeAllObjects];
        dispatch_async(dispatch_get_main_queue(), ^{
            for (NSDictionary *e in queued)
                [self send:e];
            [self startTests];
        });
        return @YES;
    }
    if ([op isEqual:@"notes"])
        return [self.store notesMatching:m[@"q"] ?: @""];
    if ([op isEqual:@"listRecent"])
        return self.recent;
    if ([op isEqual:@"clearRecent"]) {
        [self.recent removeAllObjects];
        [NSUserDefaults.standardUserDefaults removeObjectForKey:@"MERecentPaths"];
        return @YES;
    }
    if ([op isEqual:@"quick"]) {
        [self showQuick];
        return @YES;
    }
    if ([op isEqual:@"noteFolder"]) {
        [NSWorkspace.sharedWorkspace openURL:self.store.notesURL];
        return @YES;
    }
    if ([op isEqual:@"reveal"]) {
        if (url && ([self.permitted containsObject:url.path] || [self.store isNote:url]))
            [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[ url ]];
        return @YES;
    }
    if ([op isEqual:@"open"]) {
        [self receiveURLs:chooseURLs(NO)];
        return @YES;
    }
    if ([op isEqual:@"folder"]) {
        NSURL *dir = chooseURLs(YES).firstObject;
        return dir ? [self chooseFolder:dir] : NSNull.null;
    }
    if ([op isEqual:@"children"] && url && [self.permitted containsObject:url.path])
        return [self children:url error:error];
    if ([op isEqual:@"read"] && url)
        return [self openPath:url force:[m[@"reload"] boolValue] error:error];
    if ([op isEqual:@"save"])
        return [self saveMessage:m url:url error:error];
    if ([op isEqual:@"changed"] && url)
        return @(self.opened[url.path].changedOutside);
    if ([op isEqual:@"closed"]) {
        if (url)
            [self.opened removeObjectForKey:url.path];
        return @YES;
    }
    if ([op isEqual:@"deleteNote"] && url && [self.store isNote:url]) {
        if (ask(@"將這筆記事移到垃圾桶？", @"可從 Finder 的垃圾桶復原。", @[ @"移到垃圾桶", @"取消" ],
                YES) != 0)
            return @NO;
        if (![NSFileManager.defaultManager trashItemAtURL:url resultingItemURL:NULL error:error])
            return nil;
        [self.opened removeObjectForKey:url.path];
        return @YES;
    }
    if ([op isEqual:@"confirmClose"]) {
        NSInteger i = ask([NSString stringWithFormat:@"要儲存「%@」的變更嗎？", m[@"name"]],
                          @"未儲存的變更將會遺失。", @[ @"儲存", @"取消", @"不儲存" ], NO);
        return i == 0 ? @"save" : (i == 2 ? @"discard" : @"cancel");
    }
    if ([op isEqual:@"recovery"])
        return @([self.store keepRecovery:m[@"draft"] error:error]);
    if ([op isEqual:@"discard"]) {
        [self.store discardRecovery:m[@"rid"]];
        return @YES;
    }
    if ([op isEqual:@"approve"]) {
        [self endClose:[m[@"ok"] boolValue]];
        return @YES;
    }
    if ([op isEqual:@"title"]) {
        self.window.title = [NSString stringWithFormat:@"%@  —  Meteor Edit", m[@"title"] ?: @""];
        self.window.documentEdited = [m[@"dirty"] boolValue];
        return @YES;
    }
    if ([op isEqual:@"share"]) {
        NSString *text = m[@"text"];
        if (![text isKindOfClass:NSString.class] || !text.length)
            return @NO;
        NSSharingServicePicker *picker = [[NSSharingServicePicker alloc] initWithItems:@[ text ]];
#ifdef ME_TEST
        // Never open a sharing service from an automated test.
        return picker ? text : @"";
#else
        CGFloat x = [m[@"x"] doubleValue], y = [m[@"y"] doubleValue];
        if (!self.web.isFlipped)
            y = NSHeight(self.web.bounds) - y;
        [picker showRelativeToRect:NSMakeRect(x, y, 1, 1) ofView:self.web preferredEdge:NSMinYEdge];
        return @YES;
#endif
    }
    if ([op isEqual:@"copy"] || [op isEqual:@"paste"]) {
#ifdef ME_TEST
        NSPasteboard *pb = [NSPasteboard pasteboardWithName:@"MeteorEdit-Test"];
#else
        NSPasteboard *pb = NSPasteboard.generalPasteboard;
#endif
        if ([op isEqual:@"paste"])
            return [pb stringForType:NSPasteboardTypeString] ?: @"";
        [pb clearContents];
        return @([pb setString:m[@"text"] forType:NSPasteboardTypeString]);
    }
    if ([op isEqual:@"prefs"]) {
        self.preferences = m[@"prefs"];
        [NSUserDefaults.standardUserDefaults setObject:self.preferences forKey:@"MEPreferences"];
        [self updateAppearance];
        return @YES;
    }
    if ([op isEqual:@"ruff"]) {
        NSURL *dataURL = [NSBundle.mainBundle URLForResource:@"ruff" withExtension:@"wasm"];
        return [[NSData dataWithContentsOfURL:dataURL options:0
                                        error:error] base64EncodedStringWithOptions:0];
    }
    if (error)
        *error = MEError(@"無法執行這項操作。");
    return nil;
}
- (void)userContentController:(WKUserContentController *)u
      didReceiveScriptMessage:(WKScriptMessage *)msg
                 replyHandler:(void (^)(id, NSString *))reply {
    if (!msg.frameInfo.isMainFrame || ![msg.body isKindOfClass:NSDictionary.class] ||
        ![msg.frameInfo.request.URL.path isEqual:self.entry.path]) {
        reply(nil, @"無法辨識來源。");
        return;
    }
    if ([msg.body[@"op"] isEqual:@"preferFile"]) {
        MEFile *file = self.opened[msg.body[@"path"]];
        if (!file || file.note) {
            reply(nil, @"請先開啟已儲存的檔案。");
            return;
        }
        NSURL *url = file.url;
        NSWorkspace *ws = NSWorkspace.sharedWorkspace;
        NSURL *app = NSBundle.mainBundle.bundleURL;
        if ([[ws URLForApplicationToOpenURL:url].path isEqual:app.path]) {
            reply(@YES, nil);
            return;
        }
        [ws setDefaultApplicationAtURL:app
                       toOpenFileAtURL:url
                     completionHandler:^(NSError *error) {
                         dispatch_async(dispatch_get_main_queue(), ^{
                             BOOL ok = [[NSWorkspace.sharedWorkspace URLForApplicationToOpenURL:url].path
                                 isEqual:app.path];
                             if (ok)
                                 reply(@YES, nil);
                             else
                                 reply(nil, error.localizedDescription
                                                ?: @"Finder 未接受變更，可在檔案的「取得資訊」中選擇 "
                                                   @"Meteor Edit。");
                         });
                     }];
        return;
    }
    NSError *error = nil;
    id result = [self dispatchMessage:msg.body error:&error];
    if (error) {
        reply(nil, error.localizedDescription);
        return;
    }
    reply(result ?: NSNull.null, nil);
}
@end
