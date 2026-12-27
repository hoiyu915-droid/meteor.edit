#import <AppKit/AppKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
int main(int argc, const char **argv) {
    @autoreleasepool {
        NSWorkspace *ws = [NSWorkspace sharedWorkspace];
        NSMutableArray *out = [NSMutableArray array];
        NSURL *dir = [[NSURL fileURLWithPath:NSTemporaryDirectory()
                                 isDirectory:YES] URLByAppendingPathComponent:NSUUID.UUID.UUIDString
                                                                  isDirectory:YES];
        [[NSFileManager defaultManager] createDirectoryAtURL:dir
                                 withIntermediateDirectories:YES
                                                  attributes:nil
                                                       error:NULL];
        for (int i = 1; i < argc; i++) {
            NSString *ext = @(argv[i]);
            NSString *name = [ext hasPrefix:@"@"] ? [ext substringFromIndex:1]
                                                  : [@"Sample." stringByAppendingString:ext];
            if (!name.length || [name containsString:@"/"] || [name isEqual:@"."] ||
                [name isEqual:@".."]) {
                [NSFileManager.defaultManager removeItemAtURL:dir error:NULL];
                return 2;
            }
            NSURL *url = [dir URLByAppendingPathComponent:name];
            if (![@"Text 只供測試\n" writeToURL:url
                                     atomically:YES
                                       encoding:NSUTF8StringEncoding
                                          error:NULL]) {
                [NSFileManager.defaultManager removeItemAtURL:dir error:NULL];
                return 3;
            }
            UTType *type = nil;
            [url getResourceValue:&type forKey:NSURLContentTypeKey error:NULL];
            NSURL *app = [ws URLForApplicationToOpenURL:url];
            NSString *bid = app ? [NSBundle bundleWithURL:app].bundleIdentifier : nil;
            NSString *ident = type.identifier ?: @"";
            NSMutableArray *parents = [NSMutableArray array];
            for (UTType *t in type.supertypes)
                [parents addObject:t.identifier];
            [out addObject:@{
                @"ext" : ext,
                @"name" : name,
                @"uti" : ident,
                @"bundle" : bid ?: @"",
                @"path" : app.path ?: @"",
                @"text" : @([type conformsToType:UTTypeText]),
                @"parents" : parents,
                @"tags" : type.tags[UTTagClassFilenameExtension] ?: @[]
            }];
        }
        [[NSFileManager defaultManager] removeItemAtURL:dir error:NULL];
        NSData *json =
            [NSJSONSerialization dataWithJSONObject:out
                                            options:NSJSONWritingPrettyPrinted | NSJSONWritingSortedKeys
                                              error:NULL];
        fwrite(json.bytes, 1, json.length, stdout);
    }
}
