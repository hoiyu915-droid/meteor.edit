- (void)snap:(NSString *)name next:(void (^)(void))next {
    WKSnapshotConfiguration *c = [WKSnapshotConfiguration new];
    c.snapshotWidth = @(self.web.bounds.size.width / 2);
    [self.web
        takeSnapshotWithConfiguration:c
                    completionHandler:^(NSImage *image, NSError *err) {
                        if (image) {
                            NSBitmapImageRep *b =
                                [[NSBitmapImageRep alloc] initWithData:image.TIFFRepresentation];
                            [[b representationUsingType:NSBitmapImageFileTypePNG properties:@{}]
                                writeToURL:[self.store.root URLByAppendingPathComponent:
                                                                [name stringByAppendingString:@".png"]]
                                atomically:YES];
                        }
                        if (err)
                            NSLog(@"SNAP %@", err);
                        next();
                    }];
}
- (void)testQuickTools {
    NSStackView *row = nil;
    for (NSView *v in self.quick.contentView.subviews)
        if ([v isKindOfClass:NSStackView.class])
            row = (NSStackView *)v;
    NSMutableDictionary *buttons = [NSMutableDictionary dictionary];
    for (NSView *v in row.arrangedSubviews)
        if ([v isKindOfClass:NSButton.class] && v.toolTip)
            buttons[v.toolTip] = (NSButton *)v;
    if (buttons.count != 6) {
        NSLog(@"Missing QuickNote buttons");
        exit(6);
    }
    NSTextView *editor = self.quick.editor;
    [self.quick makeFirstResponder:editor];
    // Simulated mouse clicks all run inside a single native callback. Give
    // each the undo group that the macOS event loop normally supplies.
    NSUndoManager *undo = editor.undoManager;
    undo.groupsByEvent = NO;
    [undo beginUndoGrouping];
    [editor insertText:@"測試記事：台灣輸入法 ✨\nasync def hello():"
        replacementRange:NSMakeRange(NSNotFound, 0)];
    [undo endUndoGrouping];
    NSString *original = editor.string.copy;
    [editor selectAll:nil];
    NSButton *list = buttons[@"項目清單"], *task = buttons[@"待辦清單"];
    [undo beginUndoGrouping];
    [list performClick:nil];
    [undo endUndoGrouping];
    if (![editor.string hasPrefix:@"- 測試"] || ![editor.string containsString:@"\n- async"]) {
        NSLog(@"Quick list failed");
        exit(6);
    }
    [undo beginUndoGrouping];
    [task performClick:nil];
    [undo endUndoGrouping];
    if (![editor.string hasPrefix:@"- [ ] 測試"] || ![editor.string containsString:@"\n- [ ] async"]) {
        NSLog(@"Quick tasks failed");
        exit(6);
    }
    [undo beginUndoGrouping];
    [task performClick:nil];
    [undo endUndoGrouping];
    if (![editor.string isEqual:original]) {
        NSLog(@"Quick toggle failed");
        exit(6);
    }
    [editor.undoManager undo];
    if (![editor.string hasPrefix:@"- [ ] 測試"]) {
        NSLog(@"Quick undo failed %@, length %lu", undo, (unsigned long)editor.string.length);
        exit(6);
    }
    [editor.undoManager redo];
    if (![editor.string isEqual:original]) {
        NSLog(@"Quick redo failed");
        exit(6);
    }
    undo.groupsByEvent = YES;
    NSLog(@"QuickNote list, tasks, undo, redo and persistence passed");
}
- (void)startTests {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 450 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        NSLog(@"READY hotkey=%d", self.registeredKey);
        for (NSNumber *button in
             @[ @(NSWindowCloseButton), @(NSWindowMiniaturizeButton), @(NSWindowZoomButton) ]) {
            NSButton *b = [self.window standardWindowButton:button.integerValue];
            if (!b || b.hidden || !b.enabled || b.frame.size.width <= 0) {
                NSLog(@"Missing native window button %@", button);
                exit(9);
            }
            NSLog(@"Native button %@ visible and enabled, frame %@", button, NSStringFromRect(b.frame));
        }
        [self snap:@"start"
              next:^{
                  BOOL background = NSProcessInfo.processInfo.environment[@"ME_HEADLESS"] != nil;
                  if (background) {
                      self.quick.draft = [MEFile new];
                      self.quick.draft.note = YES;
                  } else {
                      [self.quick showNote];
                      if (!self.quick.isVisible || self.quick.firstResponder != self.quick.editor) {
                          NSLog(@"Quick focus failed");
                          exit(6);
                      }
                  }
                  [self testQuickTools];
                  NSView *v = self.quick.contentView;
                  v.wantsLayer = YES;
                  v.layer.backgroundColor = self.quick.backgroundColor.CGColor;
                  [v layoutSubtreeIfNeeded];
                  NSBitmapImageRep *rep = [v bitmapImageRepForCachingDisplayInRect:v.bounds];
                  [v cacheDisplayInRect:v.bounds toBitmapImageRep:rep];
                  [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}]
                      writeToURL:[self.store.root URLByAppendingPathComponent:@"quick.png"]
                      atomically:YES];
                  if (![self.quick finish:NO]) {
                      NSLog(@"Quick finish failed");
                      exit(6);
                  }
                  if ([self.store notesMatching:@"台灣輸入法"].count != 1) {
                      NSLog(@"Quick failed");
                      exit(6);
                  }
                  NSURL *file = [self.store.root URLByAppendingPathComponent:@"命名 範例.json"];
                  [@"{\"answer\":42,\"hello\":\"世界\"}\r\n" writeToURL:file
                                                             atomically:YES
                                                               encoding:NSUTF8StringEncoding
                                                                  error:NULL];
                  [self.permitted addObject:file.path];
                  NSURL *dot = [self.store.root URLByAppendingPathComponent:@".env"];
                  [@"LOCAL_TEST=sample\n" writeToURL:dot
                                          atomically:YES
                                            encoding:NSUTF8StringEncoding
                                               error:NULL];
                  NSDictionary *dir = [self chooseFolder:self.store.root];
                  NSString *path = NSProcessInfo.processInfo.environment[@"ME_TEST_SCRIPT"];
                  NSString *script =
                      [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:NULL];
                  NSString *jsonExample = [NSString stringWithContentsOfFile:@"Examples/模型設定.json"
                                                                    encoding:NSUTF8StringEncoding
                                                                       error:NULL];
                  if (!script || !jsonExample) {
                      NSLog(@"Missing test input");
                      exit(7);
                  }
                  [self.web
                      callAsyncJavaScript:script
                                arguments:@{
                                    @"sample" : file.path,
                                    @"project" : dir,
                                    @"jsonExample" : jsonExample
                                }
                                  inFrame:nil
                           inContentWorld:WKContentWorld.pageWorld
                        completionHandler:^(id result, NSError *error) {
                            NSLog(@"RESULT %@ ERROR %@", result, error.userInfo);
                            NSPasteboard *pb = [NSPasteboard pasteboardWithName:@"MeteorEdit-Test"];
                            BOOL copied = [[pb stringForType:NSPasteboardTypeString]
                                hasPrefix:@"\x60\x60\x60python\n"];
                            NSString *fileRead = [NSString stringWithContentsOfURL:file
                                                                          encoding:NSUTF8StringEncoding
                                                                             error:NULL];
                            BOOL saved = [fileRead containsString:@"\r\n  \"answer\": 42"];
                            NSLog(@"CLIPBOARD=%d CRLF=%d AUTO_NOTE=%d", copied, saved,
                                  [[self.store notesMatching:@"新內容"] count] == 1);
                            BOOL noteSaved = [self.store notesMatching:@"新內容"].count == 1;
                            [self snap:@"end"
                                  next:^{
                                      exit(!error && copied && saved && noteSaved &&
                                                   [result[@"ok"] boolValue]
                                               ? 0
                                               : 8);
                                  }];
                        }];
              }];
    });
}
