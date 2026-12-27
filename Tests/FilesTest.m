#import "../Sources/Files.h"
static int checks = 0;
static void expect(BOOL ok, NSString *name) {
    checks++;
    if (!ok) {
        fprintf(stderr, "FAIL %s\n", name.UTF8String);
        exit(1);
    }
}
int main(void) {
    @autoreleasepool {
        NSURL *root = [[NSURL fileURLWithPath:NSTemporaryDirectory()
                                  isDirectory:YES] URLByAppendingPathComponent:NSUUID.UUID.UUIDString
                                                                   isDirectory:YES];
        NSFileManager *fm = NSFileManager.defaultManager;
        NSError *err = nil;
        MEStore *store = [[MEStore alloc] initWithRoot:root];
        expect([fm fileExistsAtPath:store.notesURL.path], @"note folder exists");
        expect([[fm attributesOfItemAtPath:store.root.path
                                     error:NULL][NSFilePosixPermissions] intValue] == 0700,
               @"private note folder");
        NSString *sample = @"Meteor 📝 文字\ncode\n";
        for (NSString *encoding in @[ @"UTF-8", @"UTF-8 BOM", @"UTF-16 LE", @"UTF-16 BE" ]) {
            for (NSString *ending in @[ @"LF", @"CRLF", @"CR" ]) {
                MEFile *doc = [MEFile new];
                doc.encoding = encoding;
                doc.ending = ending;
                NSURL *url =
                    [root URLByAppendingPathComponent:[NSString stringWithFormat:@"%@ %@.txt", encoding,
                                                                                 ending]];
                expect([doc save:sample to:url error:&err], @"save text");
                MEFile *read = [MEFile read:url error:&err];
                expect([read.content isEqual:sample] && [read.encoding isEqual:encoding] &&
                           [read.ending isEqual:ending],
                       @"encoding/line ending round-trip");
                NSData *original = [NSData dataWithContentsOfURL:url];
                expect([read save:read.content to:url error:&err] &&
                           [original isEqual:[NSData dataWithContentsOfURL:url]],
                       @"unchanged bytes");
                expect(![read changedOutside], @"freshly saved");
                [@"other" writeToURL:url atomically:YES encoding:NSUTF8StringEncoding error:&err];
                expect([read changedOutside], @"detect changes made outside editor");
            }
        }
        NSURL *script = [root URLByAppendingPathComponent:@"run.sh"];
        MEFile *file = [MEFile new];
        [file save:@"echo ok" to:script error:NULL];
        [fm setAttributes:@{NSFilePosixPermissions : @0750} ofItemAtPath:script.path error:NULL];
        [file save:@"echo done\n" to:script error:&err];
        expect([[fm attributesOfItemAtPath:script.path
                                     error:NULL][NSFilePosixPermissions] intValue] == 0750,
               @"preserve script permissions");
        NSURL *link = [root URLByAppendingPathComponent:@"linked.sh"];
        [fm createSymbolicLinkAtURL:link withDestinationURL:script error:&err];
        MEFile *linked = [MEFile read:link error:&err];
        expect([linked.url.path isEqual:MECanonical(script).path], @"follow symbol links");
        expect([linked save:@"echo 2\n" to:link error:&err], @"save through symbol link");
        expect([fm destinationOfSymbolicLinkAtPath:link.path error:NULL] != nil,
               @"symbol link remains in place");
        NSURL *bad = [root URLByAppendingPathComponent:@"binary.ts"];
        [[NSData dataWithBytes:"a\0b" length:3] writeToURL:bad atomically:YES];
        expect(![MEFile read:bad error:&err] && err, @"reject embedded NUL");
        [[NSData dataWithBytes:"\xff\xfe\x00" length:3] writeToURL:bad atomically:YES];
        expect(![MEFile read:bad error:&err], @"reject malformed UTF-16");
        [@"first\rsecond\r\nthird\n" writeToURL:script
                                     atomically:YES
                                       encoding:NSUTF8StringEncoding
                                          error:NULL];
        expect([[[MEFile read:script error:NULL] ending] isEqual:@"Mixed"], @"detect mixed endings");
        NSURL *noteURL = store.newNoteURL;
        MEFile *note = [MEFile new];
        note.note = YES;
        expect([note save:sample to:noteURL error:&err], @"save note");
        expect([[fm attributesOfItemAtPath:noteURL.path
                                     error:NULL][NSFilePosixPermissions] intValue] == 0600,
               @"private note");
        expect([store isNote:noteURL] && ![store isNote:script], @"constrain notes to directory");
        expect([store notesMatching:@"文字"].count == 1 &&
                   [store notesMatching:@"not present"].count == 0,
               @"search notes");
        MEStore *restart = [[MEStore alloc] initWithRoot:root];
        expect([restart notesMatching:@"📝"].count == 1, @"reopen after restart");
        NSURL *outside = [root URLByAppendingPathComponent:@"outside.md"];
        [@"outside" writeToURL:outside atomically:YES encoding:NSUTF8StringEncoding error:NULL];
        NSURL *escape = [store.notesURL URLByAppendingPathComponent:@"linked.md"];
        [fm createSymbolicLinkAtURL:escape withDestinationURL:outside error:NULL];
        expect(![store isNote:escape] && [store notesMatching:@"outside"].count == 0,
               @"ignore symlinks leaving notes folder");
        NSString *key = NSUUID.UUID.UUIDString;
        NSDictionary *draft = @{@"rid" : key, @"content" : sample};
        expect([store keepRecovery:draft error:&err], @"store unsaved draft");
        expect([restart.recoveries.firstObject isEqual:draft], @"recover after restart");
        [store discardRecovery:key];
        expect(!restart.recoveries.count, @"discard recovered draft");
        expect(![store keepRecovery:@{@"rid" : @"../../../invalid"} error:&err],
               @"reject invalid recovery id");
        [fm removeItemAtURL:root error:NULL];
        printf("PASS %d native filesystem checks\n", checks);
    }
    return 0;
}
