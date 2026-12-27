#import "App.h"

static OSStatus pressed(EventHandlerCallRef next, EventRef event, void *ctx) {
    EventHotKeyID key = {0};
    GetEventParameter(event, kEventParamDirectObject, typeEventHotKeyID, NULL, sizeof(key), NULL, &key);
    if (key.signature != 'MEdt' || key.id != 1)
        return eventNotHandledErr;
    MEApp *app = (__bridge MEApp *)ctx;
    [app showQuick];
    return noErr;
}

@implementation MEApp
- (instancetype)init {
    if ((self = [super init])) {
        _queue = [NSMutableArray array];
        _opened = [NSMutableDictionary dictionary];
        _permitted = [NSMutableSet set];
        _recent = [[NSUserDefaults.standardUserDefaults stringArrayForKey:@"MERecentPaths"] mutableCopy]
                      ?: [NSMutableArray array];
        _preferences = [NSUserDefaults.standardUserDefaults dictionaryForKey:@"MEPreferences"] ?: @{};
        NSURL *root = [[NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory
                                                            inDomains:NSUserDomainMask] firstObject];
        root = [root URLByAppendingPathComponent:@"Meteor Edit" isDirectory:YES];
#ifdef ME_TEST
        root = [NSURL fileURLWithPath:NSProcessInfo.processInfo.environment[@"ME_TEST_ROOT"]
                          isDirectory:YES];
        _recent = [NSMutableArray array];
        _preferences = @{};
#endif
        _store = [[MEStore alloc] initWithRoot:root];
    }
    return self;
}
- (NSMenu *)menu:(NSString *)name {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:name action:nil keyEquivalent:@""];
    item.submenu = [[NSMenu alloc] initWithTitle:name];
    [NSApp.mainMenu addItem:item];
    return item.submenu;
}
- (void)populate:(NSMenu *)menu items:(NSArray *)items {
    for (NSArray *row in items) {
        if (row.count == 0) {
            [menu addItem:NSMenuItem.separatorItem];
            continue;
        }
        NSString *action = row[1], *key = row.count > 2 ? row[2] : @"";
        BOOL routed = ![action hasSuffix:@":"];
        NSMenuItem *i = [menu addItemWithTitle:row[0]
                                        action:routed ? @selector(route:) : NSSelectorFromString(action)
                                 keyEquivalent:key];
        if (routed) {
            i.target = self;
            i.representedObject = action;
        }
        if (row.count > 3)
            i.keyEquivalentModifierMask = [row[3] unsignedIntegerValue];
    }
}
- (void)installMenus {
    NSApp.mainMenu = [NSMenu new];
    NSNumber *shift = @(NSEventModifierFlagCommand | NSEventModifierFlagShift),
             *opt = @(NSEventModifierFlagCommand | NSEventModifierFlagOption);
    NSMenu *app = [self menu:@"Meteor Edit"];
    [self populate:app
             items:@[
                 @[ @"關於 Meteor Edit", @"orderFrontStandardAboutPanel:" ], @[],
                 @[ @"隱藏 Meteor Edit", @"hide:", @"h" ],
                 @[ @"隱藏其他", @"hideOtherApplications:", @"h", opt ],
                 @[ @"顯示全部", @"unhideAllApplications:" ], @[],
                 @[ @"結束 Meteor Edit", @"terminate:", @"q" ]
             ]];
    NSMenu *file = [self menu:@"檔案"];
    [self populate:file
             items:@[
                 @[ @"新增文件", @"new", @"n" ], @[ @"快速記事", @"quick", @"n", opt ],
                 @[ @"開啟…", @"open", @"o" ], @[ @"開啟資料夾…", @"folder", @"o", shift ], @[],
                 @[ @"儲存", @"save", @"s" ], @[ @"另存新檔…", @"saveAs", @"s", shift ],
                 @[ @"全部儲存", @"saveAll", @"s", opt ], @[ @"重新讀取檔案", @"reload" ], @[],
                 @[ @"分享文字…", @"share" ], @[ @"在 Finder 顯示", @"reveal" ],
                 @[ @"將此檔案設為用 Meteor Edit 開啟", @"preferFile" ],
                 @[ @"打開快速記事資料夾", @"noteFolder" ], @[], @[ @"關閉分頁", @"close", @"w" ],
                 @[ @"關閉視窗", @"closeWindow", @"w", shift ]
             ]];
    NSMenu *edit = [self menu:@"編輯"];
    [self
        populate:edit
           items:@[
               @[ @"復原", @"undo", @"z" ], @[ @"重做", @"redo", @"z", shift ], @[],
               @[ @"剪下", @"cut:", @"x" ], @[ @"複製", @"copy:", @"c" ], @[ @"貼上", @"paste:", @"v" ],
               @[ @"全選", @"selectAll:", @"a" ], @[], @[ @"尋找與取代…", @"find", @"f" ],
               @[ @"尋找下一個", @"findNext", @"g" ], @[ @"尋找上一個", @"findPrevious", @"g", shift ],
               @[ @"前往行號…", @"goLine", @"l" ], @[], @[ @"切換行註解", @"comment", @"/" ],
               @[ @"增加縮排", @"indent", @"]" ], @[ @"減少縮排", @"outdent", @"[" ]
           ]];
    NSMenu *code = [self menu:@"程式碼"];
    [self populate:code
             items:@[
                 @[ @"格式化文件", @"format", @"f", shift ], @[ @"檢查格式", @"validate", @"k", shift ],
                 @[ @"複製為 Markdown 程式碼區塊", @"copyCode", @"c", shift ],
                 @[ @"插入程式碼區塊", @"insertFence", @"b", shift ],
                 @[ @"JSON 陣列與 JSONL 互轉", @"convert" ], @[], @[ @"摺疊所有區塊", @"foldAll" ],
                 @[ @"展開所有區塊", @"unfoldAll" ]
             ]];
    NSMenu *view = [self menu:@"顯示"];
    [self populate:view
             items:@[
                 @[ @"顯示或隱藏側邊欄", @"sidebar", @"b" ], @[ @"顯示或隱藏編輯工具列", @"tools" ],
                 @[ @"Markdown 預覽", @"preview", @"v", shift ],
                 @[ @"自動換行", @"wrap", @"z", @(NSEventModifierFlagOption) ], @[ @"行號", @"numbers" ],
                 @[ @"切換外觀", @"theme" ], @[], @[ @"放大字體", @"larger", @"=" ],
                 @[ @"縮小字體", @"smaller", @"-" ], @[ @"重設字體大小", @"zoomReset", @"0" ], @[],
                 @[
                     @"進入全螢幕", @"toggleFullScreen:", @"f",
                     @(NSEventModifierFlagControl | NSEventModifierFlagCommand)
                 ]
             ]];
    NSMenu *win = [self menu:@"視窗"];
    NSApp.windowsMenu = win;
    [self populate:win
             items:@[
                 @[ @"縮到最小", @"performMiniaturize:", @"m" ], @[ @"縮放", @"performZoom:" ], @[],
                 @[ @"編輯器", @"show", @"1" ], @[ @"下一個分頁", @"nextTab", @"]", shift ],
                 @[ @"上一個分頁", @"prevTab", @"[", shift ],
                 @[ @"重開已關閉的分頁", @"reopen", @"t", shift ]
             ]];
    NSMenu *help = [self menu:@"輔助說明"];
    [self populate:help
             items:@[
                 @[ @"快速上手", @"welcome" ], @[ @"鍵盤快捷鍵", @"help", @"/", shift ],
                 @[ @"第三方軟體授權", @"licenses" ]
             ]];
}
- (void)route:(NSMenuItem *)item {
    NSString *cmd = item.representedObject;
    if ([cmd isEqual:@"quick"]) {
        [self showQuick];
        return;
    }
    if ([cmd isEqual:@"show"]) {
        [self show];
        return;
    }
    if ([cmd isEqual:@"closeWindow"]) {
        [self.window performClose:nil];
        return;
    }
    if ([cmd isEqual:@"licenses"]) {
        NSURL *u = [NSBundle.mainBundle URLForResource:@"ThirdParty" withExtension:@"txt"];
        if (u)
            [self receiveURLs:@[ u ]];
        return;
    }
    if (self.quick.isKeyWindow) {
        if ([cmd isEqual:@"close"]) {
            [self.quick finish:NO];
            return;
        }
        if ([cmd isEqual:@"undo"]) {
            [self.quick.editor.undoManager undo];
            return;
        }
        if ([cmd isEqual:@"redo"]) {
            [self.quick.editor.undoManager redo];
            return;
        }
        if (![self.quick finish:NO])
            return;
    }
    if ([cmd isEqual:@"close"] && !self.window.visible)
        return;
    [self show];
    [self command:cmd];
}
- (void)showQuick {
    if (NSApp.modalWindow) {
        NSBeep();
        return;
    }
    [self.quick toggle];
}
- (void)statusClick:(id)sender {
    NSEvent *event = NSApp.currentEvent;
    if (event.type == NSEventTypeRightMouseUp || event.modifierFlags & NSEventModifierFlagControl) {
        NSMenu *m = [NSMenu new];
        [self populate:m
                 items:@[
                     @[ @"快速記事", @"quick" ], @[ @"打開 Meteor Edit", @"show" ],
                     @[ @"打開快速記事資料夾", @"noteFolder" ], @[],
                     @[ @"結束 Meteor Edit", @"terminate:" ]
                 ]];
        [m popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, -5) inView:self.status.button];
    } else
        [self showQuick];
}
- (void)installQuick {
    self.quick = [[MEQuick alloc] initWithStore:self.store];
    __weak MEApp *weak = self;
    self.quick.onCommit = ^(NSURL *url, BOOL expand) {
        MEApp *s = weak;
        if (!s)
            return;
        [s send:@{@"type" : @"notes"}];
        if (expand) {
            if (url)
                [s receiveURLs:@[ url ]];
            else {
                [s show];
                [s command:@"new"];
            }
        }
    };
    self.status = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
    self.status.button.image = [NSImage imageWithSystemSymbolName:@"square.and.pencil"
                                         accessibilityDescription:@"Meteor Edit 快速記事"];
    self.status.button.target = self;
    self.status.button.action = @selector(statusClick:);
    [self.status.button sendActionOn:NSEventMaskLeftMouseUp | NSEventMaskRightMouseUp];
    EventTypeSpec kind = {kEventClassKeyboard, kEventHotKeyPressed};
    EventHotKeyID key = {'MEdt', 1};
    if (InstallApplicationEventHandler(pressed, 1, &kind, (__bridge void *)self, &_hotHandler) == noErr)
        self.registeredKey = RegisterEventHotKey(kVK_ANSI_N, cmdKey | optionKey, key,
                                                 GetApplicationEventTarget(), 0, &_hotKey) == noErr;
    self.status.button.toolTip = self.registeredKey ? @"快速記事  ⌥⌘N｜按右鍵開啟選單"
                                                    : @"快速記事｜快捷鍵已被占用，請按一下記事";
}
- (void)updateAppearance {
    NSString *theme = self.preferences[@"theme"];
    NSAppearance *a = [theme isEqual:@"light"]  ? [NSAppearance appearanceNamed:NSAppearanceNameAqua]
                      : [theme isEqual:@"dark"] ? [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]
                                                : nil;
    self.window.appearance = a;
    self.quick.appearance = a;
}
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [self installMenus];
    [self installQuick];
    NSRect r = NSScreen.mainScreen.visibleFrame;
    self.window =
        [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, MIN(1210, r.size.width * 0.90),
                                                         MIN(778, r.size.height * 0.86))
                                    styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable |
                                              NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable
                                      backing:NSBackingStoreBuffered
                                        defer:NO];
    self.window.title = @"Meteor Edit";
    self.window.minSize = NSMakeSize(790, 488);
    self.window.releasedWhenClosed = NO;
    self.window.delegate = self;
    self.window.tabbingMode = NSWindowTabbingModeDisallowed;
    [self.window center];
    [self.window setFrameAutosaveName:@"MeteorEditMain"];
    [self updateAppearance];
    WKWebViewConfiguration *cfg = [WKWebViewConfiguration new];
    cfg.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    [cfg.userContentController addScriptMessageHandlerWithReply:self
                                                   contentWorld:WKContentWorld.pageWorld
                                                           name:@"meteor"];
    self.web = [[WKWebView alloc] initWithFrame:self.window.contentView.bounds configuration:cfg];
    self.web.navigationDelegate = self;
    self.web.allowsBackForwardNavigationGestures = NO;
    self.web.allowsMagnification = NO;
    self.web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    self.window.contentView = self.web;
    self.entry = [NSBundle.mainBundle URLForResource:@"index"
                                       withExtension:@"html"
                                        subdirectory:@"Editor"];
#ifdef ME_TEST
    [self.web.configuration.userContentController
        addUserScript:[[WKUserScript alloc]
                            initWithSource:@"window.__errors=[];window.addEventListener('error',e=>__"
                                           @"errors.push([String(e.message),e.filename,e.lineno,e.colno,"
                                           @"String(e.error?.stack)]));window.addEventListener('"
                                           @"unhandledrejection',e=>__errors.push(String(e.reason)))"
                             injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                          forMainFrameOnly:YES]];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 6 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (!self.ready)
            [self.web evaluateJavaScript:@"JSON.stringify([window.__errors,document.body.innerText."
                                         @"slice(0,500),document.baseURI,typeof window.receive])"
                       completionHandler:^(id result, NSError *error) {
                           NSLog(@"START FAILED %@ %@", result, error);
                           exit(5);
                       }];
    });
#endif
    [self.web loadFileURL:self.entry allowingReadAccessToURL:self.entry.URLByDeletingLastPathComponent];
#ifdef ME_TEST
    if (NSProcessInfo.processInfo.environment[@"ME_HEADLESS"]) {
        [self.window orderBack:nil];
        return;
    }
#endif
    [self show];
}
- (void)webView:(WKWebView *)w
    decidePolicyForNavigationAction:(WKNavigationAction *)a
                    decisionHandler:(void (^)(WKNavigationActionPolicy))cb {
    cb(a.targetFrame.isMainFrame && a.request.URL.isFileURL &&
               [a.request.URL.path isEqual:self.entry.path]
           ? WKNavigationActionPolicyAllow
           : WKNavigationActionPolicyCancel);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)w {
    self.ready = NO;
    self.closing = NO;
    if (self.quitting) {
        [NSApp replyToApplicationShouldTerminate:NO];
        self.quitting = NO;
    }
    [self.opened removeAllObjects];
    [w reload];
}
- (void)show {
    if (!self.window)
        return;
    [NSApp activateIgnoringOtherApps:YES];
    [self.window makeKeyAndOrderFront:nil];
    if (self.window.miniaturized)
        [self.window deminiaturize:nil];
    [self.window makeFirstResponder:self.web];
}
- (void)send:(NSDictionary *)event {
    if (!self.ready) {
        [self.queue addObject:event];
        return;
    }
    [self.web callAsyncJavaScript:@"return await window.receive(event)"
                        arguments:@{@"event" : event}
                          inFrame:nil
                   inContentWorld:WKContentWorld.pageWorld
                completionHandler:^(id obj, NSError *err) {
                    if (err) {
                        NSLog(@"Editor bridge: %@", err.localizedDescription);
                        if ([event[@"type"] isEqual:@"close"])
                            [self endClose:NO];
                    }
                }];
}
- (void)command:(NSString *)name {
    [self send:@{@"type" : @"cmd", @"name" : name}];
}
- (void)receiveURLs:(NSArray<NSURL *> *)urls {
    if (!urls.count)
        return;
    [self show];
    NSMutableArray *paths = [NSMutableArray array];
    for (NSURL *input in urls) {
        if (!input.isFileURL)
            continue;
        NSURL *url = MECanonical(input);
        NSNumber *isDir = nil;
        [url getResourceValue:&isDir forKey:NSURLIsDirectoryKey error:NULL];
        if (isDir.boolValue) {
            [self send:@{@"type" : @"folder", @"folder" : [self chooseFolder:url]}];
            continue;
        }
        [self.permitted addObject:url.path];
        [paths addObject:url.path];
    }
    if (paths.count)
        [self send:@{@"type" : @"paths", @"paths" : paths}];
}
- (void)application:(NSApplication *)app openURLs:(NSArray<NSURL *> *)urls {
    [self receiveURLs:urls];
}
- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)flag {
    [self show];
    return YES;
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app {
    return NO;
}
- (BOOL)windowShouldClose:(NSWindow *)sender {
    if (!self.ready) {
        [sender orderOut:nil];
        return NO;
    }
    if (!self.closing) {
        self.closing = YES;
        [self send:@{@"type" : @"close", @"quit" : @NO}];
    }
    return NO;
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)app {
    if (self.quick.visible && ![self.quick finish:NO])
        return NSTerminateCancel;
    if (!self.ready)
        return NSTerminateNow;
    if (self.closing)
        return NSTerminateCancel;
    self.quitting = YES;
    self.closing = YES;
    [self send:@{@"type" : @"close", @"quit" : @YES}];
    return NSTerminateLater;
}
- (void)endClose:(BOOL)ok {
    if (!self.closing)
        return;
    self.closing = NO;
    if (self.quitting) {
        self.quitting = NO;
        [NSApp replyToApplicationShouldTerminate:ok];
    } else if (ok)
        [self.window orderOut:nil];
}
- (void)applicationWillTerminate:(NSNotification *)n {
    if (_hotKey)
        UnregisterEventHotKey(_hotKey);
    if (_hotHandler)
        RemoveEventHandler(_hotHandler);
}
#ifndef ME_TEST
- (void)startTests {
}
#else
#include "../Tests/Integration.inc"
#endif
@end
int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSApplication *app = NSApplication.sharedApplication;
#ifdef ME_TEST
        if (NSProcessInfo.processInfo.environment[@"ME_HEADLESS"])
            [app setActivationPolicy:NSApplicationActivationPolicyAccessory];
        else
#endif
            [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        MEApp *delegate = [MEApp new];
        app.delegate = delegate;
        [app run];
        (void)delegate;
    }
    return 0;
}
