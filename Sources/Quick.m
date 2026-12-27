#import "Quick.h"
@interface MENoteText : NSTextView
@end
@implementation MENoteText
- (void)keyDown:(NSEvent *)event {
    if (![self hasMarkedText] && event.keyCode == 53) {
        [(MEQuick *)self.window finish:NO];
        return;
    }
    [super keyDown:event];
}
- (void)cancelOperation:(id)sender {
    [(MEQuick *)self.window finish:NO];
}
@end
@interface MEQuick ()
@property (nonatomic, strong) NSTextField *placeholder, *stateLabel;
@property (nonatomic, strong) NSButton *doneButton, *undoButton, *redoButton;
@property (nonatomic, copy) NSString *saveError;
@property (nonatomic) BOOL shownOnce;
@end
@implementation MEQuick
- (BOOL)canBecomeKeyWindow {
    return YES;
}
- (BOOL)canBecomeMainWindow {
    return NO;
}
static NSTextField *label(NSString *s, CGFloat size, NSFontWeight weight) {
    NSTextField *t = [NSTextField labelWithString:s];
    t.font = [NSFont systemFontOfSize:size weight:weight];
    return t;
}
- (NSButton *)icon:(NSString *)name tip:(NSString *)tip action:(SEL)selector {
    NSImage *image = [NSImage imageWithSystemSymbolName:name accessibilityDescription:tip];
    NSButton *b = [NSButton buttonWithImage:image target:self action:selector];
    b.bordered = NO;
    b.toolTip = tip;
    b.contentTintColor = NSColor.secondaryLabelColor;
    [b.widthAnchor constraintEqualToConstant:25].active = YES;
    [b.heightAnchor constraintEqualToConstant:25].active = YES;
    return b;
}
- (instancetype)initWithStore:(MEStore *)store {
    if ((self =
             [super initWithContentRect:NSMakeRect(0, 0, 486, 288)
                              styleMask:NSWindowStyleMaskNonactivatingPanel | NSWindowStyleMaskTitled |
                                        NSWindowStyleMaskFullSizeContentView | NSWindowStyleMaskResizable
                                backing:NSBackingStoreBuffered
                                  defer:NO])) {
        _store = store;
        self.releasedWhenClosed = NO;
        self.titlebarAppearsTransparent = YES;
        self.titleVisibility = NSWindowTitleHidden;
        self.title = @"快速記事";
        self.floatingPanel = YES;
        self.level = NSFloatingWindowLevel;
        self.hidesOnDeactivate = NO;
        self.movableByWindowBackground = YES;
        self.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
                                  NSWindowCollectionBehaviorFullScreenAuxiliary |
                                  NSWindowCollectionBehaviorTransient;
        self.minSize = NSMakeSize(390, 188);
        self.backgroundColor = NSColor.textBackgroundColor;
        for (int i = 0; i < 3; i++)
            [self standardWindowButton:i].hidden = YES;
        NSView *v = self.contentView;
        NSImageView *mark =
            [NSImageView imageViewWithImage:[NSImage imageWithSystemSymbolName:@"square.and.pencil"
                                                      accessibilityDescription:@"快速記事"]];
        mark.contentTintColor = [NSColor colorWithSRGBRed:0.90 green:0.32 blue:0.12 alpha:1];
        mark.symbolConfiguration =
            [NSImageSymbolConfiguration configurationWithPointSize:17 weight:NSFontWeightSemibold];
        NSTextField *title = label(@"快速記事", 15, NSFontWeightSemibold);
        _undoButton = [self icon:@"arrow.uturn.backward" tip:@"復原  ⌘Z" action:@selector(undoNote:)];
        _redoButton = [self icon:@"arrow.uturn.forward" tip:@"重做  ⇧⌘Z" action:@selector(redoNote:)];
        NSButton *list = [self icon:@"list.bullet" tip:@"項目清單" action:@selector(toggleList:)];
        NSButton *tasks = [self icon:@"checklist" tip:@"待辦清單" action:@selector(toggleList:)];
        tasks.tag = 1;
        NSButton *expand = [self icon:@"arrow.up.left.and.arrow.down.right"
                                  tip:@"在編輯器繼續編寫  ⇧⌘↩"
                               action:@selector(expandNote:)];
        NSButton *close = [self icon:@"xmark" tip:@"儲存並收起  Esc" action:@selector(done:)];
        NSStackView *top = [NSStackView stackViewWithViews:@[
            mark, title, [NSView new], _undoButton, _redoButton, list, tasks, expand, close
        ]];
        top.spacing = 8;
        NSScrollView *scroll = [NSScrollView new];
        scroll.hasVerticalScroller = YES;
        scroll.autohidesScrollers = YES;
        scroll.drawsBackground = NO;
        _editor = [[MENoteText alloc] initWithFrame:NSMakeRect(0, 0, 438, 126)];
        _editor.richText = NO;
        _editor.importsGraphics = NO;
        _editor.allowsUndo = YES;
        _editor.automaticQuoteSubstitutionEnabled = NO;
        _editor.automaticDashSubstitutionEnabled = NO;
        _editor.automaticTextReplacementEnabled = NO;
        _editor.automaticSpellingCorrectionEnabled = NO;
        _editor.automaticLinkDetectionEnabled = NO;
        _editor.smartInsertDeleteEnabled = NO;
        _editor.font = [NSFont systemFontOfSize:16];
        _editor.drawsBackground = NO;
        _editor.textColor = NSColor.labelColor;
        _editor.verticallyResizable = YES;
        _editor.horizontallyResizable = NO;
        _editor.autoresizingMask = NSViewWidthSizable;
        _editor.minSize = NSMakeSize(0, 0);
        _editor.maxSize = NSMakeSize(CGFLOAT_MAX, CGFLOAT_MAX);
        _editor.textContainer.widthTracksTextView = YES;
        _editor.textContainer.containerSize = NSMakeSize(438, CGFLOAT_MAX);
        _editor.textContainer.lineFragmentPadding = 0;
        _editor.delegate = self;
        [_editor setAccessibilityLabel:@"記事內容"];
        scroll.documentView = _editor;
        _placeholder = label(@"記下想法，或貼上程式碼…", 16, NSFontWeightRegular);
        _placeholder.textColor = NSColor.placeholderTextColor;
        _stateLabel = label(@"自動儲存至這台 Mac", 12, NSFontWeightRegular);
        _stateLabel.textColor = NSColor.secondaryLabelColor;
        _stateLabel.lineBreakMode = NSLineBreakByTruncatingTail;
        _doneButton = [NSButton buttonWithTitle:@"完成   ⌘↩" target:self action:@selector(done:)];
        _doneButton.bezelStyle = NSBezelStyleRounded;
        _doneButton.bezelColor = [NSColor colorWithSRGBRed:0.87 green:0.30 blue:0.10 alpha:1];
        _doneButton.keyEquivalent = @"\r";
        _doneButton.keyEquivalentModifierMask = NSEventModifierFlagCommand;
        NSBox *line = [NSBox new];
        line.boxType = NSBoxSeparator;
        for (NSView *view in @[ top, scroll, _placeholder, line, _stateLabel, _doneButton ]) {
            view.translatesAutoresizingMaskIntoConstraints = NO;
            [v addSubview:view];
        }
        [NSLayoutConstraint activateConstraints:@[
            [top.leadingAnchor constraintEqualToAnchor:v.leadingAnchor constant:20],
            [top.trailingAnchor constraintEqualToAnchor:v.trailingAnchor constant:-15],
            [top.topAnchor constraintEqualToAnchor:v.topAnchor constant:14],
            [top.heightAnchor constraintEqualToConstant:26],
            [scroll.leadingAnchor constraintEqualToAnchor:v.leadingAnchor constant:20],
            [scroll.trailingAnchor constraintEqualToAnchor:v.trailingAnchor constant:-18],
            [scroll.topAnchor constraintEqualToAnchor:top.bottomAnchor constant:15],
            [scroll.bottomAnchor constraintEqualToAnchor:line.topAnchor constant:-9],
            [_placeholder.leadingAnchor constraintEqualToAnchor:scroll.leadingAnchor],
            [_placeholder.topAnchor constraintEqualToAnchor:scroll.topAnchor],
            [line.leadingAnchor constraintEqualToAnchor:v.leadingAnchor],
            [line.trailingAnchor constraintEqualToAnchor:v.trailingAnchor],
            [line.bottomAnchor constraintEqualToAnchor:v.bottomAnchor constant:-50],
            [_doneButton.trailingAnchor constraintEqualToAnchor:v.trailingAnchor constant:-16],
            [_doneButton.centerYAnchor constraintEqualToAnchor:v.bottomAnchor constant:-25],
            [_stateLabel.leadingAnchor constraintEqualToAnchor:v.leadingAnchor constant:20],
            [_stateLabel.centerYAnchor constraintEqualToAnchor:_doneButton.centerYAnchor],
            [_stateLabel.trailingAnchor constraintLessThanOrEqualToAnchor:_doneButton.leadingAnchor
                                                                 constant:-12]
        ]];
        self.initialFirstResponder = _editor;
        self.shownOnce = [self setFrameUsingName:@"MEQuickPanel"];
    }
    return self;
}
- (void)showNote {
    if (!self.visible) {
        self.draft = [MEFile new];
        self.draft.note = YES;
        self.editor.string = @"";
        [self.editor.undoManager removeAllActions];
        [self refreshUndo];
        self.placeholder.hidden = NO;
        self.saveError = nil;
        self.stateLabel.stringValue = @"自動儲存至這台 Mac";
        self.stateLabel.textColor = NSColor.secondaryLabelColor;
        NSScreen *screen = NSScreen.mainScreen;
        for (NSScreen *s in NSScreen.screens)
            if (NSPointInRect(NSEvent.mouseLocation, s.frame))
                screen = s;
        NSRect f = screen.visibleFrame;
        if (!self.shownOnce || !NSContainsRect(f, self.frame)) {
            [self setFrameOrigin:NSMakePoint(round(NSMidX(f) - self.frame.size.width / 2),
                                             round(NSMinY(f) + f.size.height * 0.60 -
                                                   self.frame.size.height / 2))];
            self.shownOnce = YES;
        }
    }
    [self makeKeyAndOrderFront:nil];
    [self makeFirstResponder:self.editor];
}
- (void)toggle {
    if (self.visible && self.isKeyWindow)
        [self finish:NO];
    else
        [self showNote];
}
- (BOOL)persist {
    NSString *s = self.editor.string;
    self.placeholder.hidden = s.length > 0;
    if (!self.draft.url &&
        ![s stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length)
        return YES;
    if (self.draft.url && [s isEqualToString:self.draft.content])
        return YES;
    NSError *error = nil;
    if (self.draft.changedOutside) {
        self.draft = [MEFile new];
        self.draft.note = YES;
    }
    if (![self.draft save:s to:self.draft.url ?: [self.store newNoteURL] error:&error]) {
        self.saveError = error.localizedDescription ?: @"無法儲存";
        self.stateLabel.textColor = NSColor.systemRedColor;
        self.stateLabel.stringValue = self.saveError;
        return NO;
    }
    self.saveError = nil;
    self.stateLabel.textColor = NSColor.secondaryLabelColor;
    self.stateLabel.stringValue = @"✓  已儲存至快速記事";
    return YES;
}
- (void)textDidChange:(NSNotification *)note {
    self.placeholder.hidden = self.editor.string.length > 0;
    if (!self.editor.hasMarkedText)
        [self persist];
    dispatch_async(dispatch_get_main_queue(), ^{
        [self refreshUndo];
    });
}
- (void)refreshUndo {
    self.undoButton.enabled = self.editor.undoManager.canUndo;
    self.redoButton.enabled = self.editor.undoManager.canRedo;
}
- (void)undoNote:(id)sender {
    [self.editor.undoManager undo];
    [self makeFirstResponder:self.editor];
    [self refreshUndo];
}
- (void)redoNote:(id)sender {
    [self.editor.undoManager redo];
    [self makeFirstResponder:self.editor];
    [self refreshUndo];
}
- (void)toggleList:(NSButton *)sender {
    NSTextView *view = self.editor;
    [self makeFirstResponder:view];
    if (view.hasMarkedText)
        [view unmarkText];
    NSRange selection = view.selectedRange;
    NSString *source = view.string;
    NSUInteger start, end;
    [source getLineStart:&start end:NULL contentsEnd:&end forRange:selection];
    NSRange range = NSMakeRange(start, end - start);
    NSArray<NSString *> *lines = [[source substringWithRange:range] componentsSeparatedByString:@"\n"];
    NSRegularExpression *prefix =
        [NSRegularExpression regularExpressionWithPattern:@"^([ \\t]*)(?:[-*+] (\\[[ xX]\\] )?)?"
                                                  options:0
                                                    error:NULL];
    BOOL tasks = sender.tag == 1, remove = YES;
    NSMutableArray *parts = [NSMutableArray array];
    for (NSString *line in lines) {
        NSTextCheckingResult *match = [prefix firstMatchInString:line
                                                         options:0
                                                           range:NSMakeRange(0, line.length)];
        NSString *indent = [line substringWithRange:[match rangeAtIndex:1]];
        BOOL task = [match rangeAtIndex:2].location != NSNotFound;
        if (match.range.length == indent.length || tasks != task)
            remove = NO;
        [parts addObject:@[ indent, [line substringFromIndex:NSMaxRange(match.range)] ]];
    }
    NSString *marker = remove ? @"" : (tasks ? @"- [ ] " : @"- ");
    NSMutableArray<NSString *> *output = [NSMutableArray array];
    for (NSArray *pair in parts)
        [output addObject:[NSString stringWithFormat:@"%@%@%@", pair[0], marker, pair[1]]];
    NSString *replacement = [output componentsJoinedByString:@"\n"];
    [view breakUndoCoalescing];
    [view insertText:replacement replacementRange:range];
    [view breakUndoCoalescing];
    NSInteger caret =
        (NSInteger)selection.location + (NSInteger)replacement.length - (NSInteger)range.length;
    view.selectedRange = selection.length ? NSMakeRange(start, replacement.length)
                                          : NSMakeRange(MAX((NSInteger)start, caret), 0);
    [view scrollRangeToVisible:view.selectedRange];
}
- (BOOL)finish:(BOOL)expand {
    if (!self.visible)
        return YES;
    if (self.editor.hasMarkedText)
        [self.editor unmarkText];
    if (![self persist]) {
        NSBeep();
        return NO;
    }
    NSURL *url = self.draft.url;
    [self saveFrameUsingName:@"MEQuickPanel"];
    [self orderOut:nil];
    if (self.onCommit)
        self.onCommit(url, expand);
    self.draft = nil;
    return YES;
}
- (void)done:(id)sender {
    [self finish:NO];
}
- (void)expandNote:(id)sender {
    [self finish:YES];
}
- (void)performClose:(id)sender {
    [self finish:NO];
}
- (BOOL)performKeyEquivalent:(NSEvent *)event {
    NSUInteger mods = event.modifierFlags & NSEventModifierFlagDeviceIndependentFlagsMask;
    if (mods & NSEventModifierFlagCommand) {
        NSString *c = event.charactersIgnoringModifiers.lowercaseString;
        if (event.keyCode == 36 || event.keyCode == 76) {
            [self finish:(mods & NSEventModifierFlagShift) != 0];
            return YES;
        }
        if ([c isEqual:@"w"]) {
            [self finish:NO];
            return YES;
        }
        if ([c isEqual:@"s"]) {
            [self persist];
            return YES;
        }
        if ([c isEqual:@"n"]) {
            if ([self finish:NO] && !(mods & NSEventModifierFlagOption))
                [self showNote];
            return YES;
        }
        if ([c isEqual:@"z"]) {
            if (mods & NSEventModifierFlagShift)
                [self.editor.undoManager redo];
            else
                [self.editor.undoManager undo];
            return YES;
        }
        NSDictionary *actions =
            @{@"a" : @"selectAll:", @"v" : @"pasteAsPlainText:", @"x" : @"cut:", @"c" : @"copy:"};
        if (actions[c]) {
            [NSApp sendAction:NSSelectorFromString(actions[c]) to:self.editor from:nil];
            return YES;
        }
    }
    return [super performKeyEquivalent:event];
}
@end
