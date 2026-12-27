#import "Files.h"
NSString *const MEErrorDomain = @"local.meteor.MeteorEdit";
NSError *MEError(NSString *message) {
    return [NSError errorWithDomain:MEErrorDomain
                               code:1
                           userInfo:@{NSLocalizedDescriptionKey : message}];
}
NSURL *MECanonical(NSURL *url) {
    return url.URLByStandardizingPath.URLByResolvingSymlinksInPath;
}
static BOOL Fail(NSError **error, NSString *text) {
    if (error)
        *error = MEError(text);
    return NO;
}
static NSString *normalize(NSString *s) {
    return [[s stringByReplacingOccurrencesOfString:@"\r\n"
                                         withString:@"\n"] stringByReplacingOccurrencesOfString:@"\r"
                                                                                     withString:@"\n"];
}
@implementation MEFile
- (instancetype)init {
    if ((self = [super init])) {
        _encoding = @"UTF-8";
        _ending = @"LF";
        _content = @"";
    }
    return self;
}
+ (instancetype)read:(NSURL *)url error:(NSError **)error {
    url = MECanonical(url);
    NSNumber *regular = nil;
    if (![url getResourceValue:&regular forKey:NSURLIsRegularFileKey error:error])
        return nil;
    if (!regular.boolValue) {
        Fail(error, @"請選擇一般文字檔。");
        return nil;
    }
    NSNumber *size = nil;
    [url getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
    if (size.unsignedLongLongValue > 64ULL * 1024 * 1024) {
        Fail(error, @"檔案超過 64 MB。請先分割檔案再開啟。");
        return nil;
    }
    NSData *data = [NSData dataWithContentsOfURL:url options:0 error:error];
    if (!data)
        return nil;
    MEFile *file = [MEFile new];
    file.url = url;
    file.original = data;
    const unsigned char *p = data.bytes;
    NSUInteger n = data.length, off = 0;
    NSStringEncoding enc = NSUTF8StringEncoding;
    if (n >= 3 && p[0] == 239 && p[1] == 187 && p[2] == 191) {
        off = 3;
        file.encoding = @"UTF-8 BOM";
    } else if (n >= 2 && p[0] == 255 && p[1] == 254) {
        off = 2;
        enc = NSUTF16LittleEndianStringEncoding;
        file.encoding = @"UTF-16 LE";
    } else if (n >= 2 && p[0] == 254 && p[1] == 255) {
        off = 2;
        enc = NSUTF16BigEndianStringEncoding;
        file.encoding = @"UTF-16 BE";
    }
    NSString *raw =
        n == off ? @"" : [[NSString alloc] initWithBytes:p + off length:n - off encoding:enc];
    if (!raw || [raw rangeOfString:@"\0"].location != NSNotFound) {
        Fail(error, @"這不是可辨識的純文字。支援 UTF-8 和含 BOM 的 UTF-16，不會開啟二進位資料。");
        return nil;
    }
    if ([raw containsString:@"\r"]) {
        NSString *rest = [raw stringByReplacingOccurrencesOfString:@"\r\n" withString:@""];
        BOOL crlf = raw.length != rest.length, cr = [rest containsString:@"\r"],
             lf = [rest containsString:@"\n"];
        file.ending = crlf + cr + lf > 1 ? @"Mixed" : crlf ? @"CRLF" : @"CR";
    }
    file.content = normalize(raw);
    return file;
}
- (NSDictionary *)metadata {
    return @{
        @"path" : self.url.path ?: @"",
        @"name" : self.url.lastPathComponent ?: @"",
        @"encoding" : self.encoding,
        @"ending" : self.ending,
        @"note" : @(self.note)
    };
}
- (NSDictionary *)payload {
    NSMutableDictionary *d = self.metadata.mutableCopy;
    d[@"content"] = self.content;
    return d;
}
- (BOOL)changedOutside {
    if (!self.url || !self.original)
        return NO;
    NSData *current = [NSData dataWithContentsOfURL:self.url];
    return ![self.original isEqualToData:current];
}
- (BOOL)save:(NSString *)text to:(NSURL *)url error:(NSError **)error {
    url = MECanonical(url);
    NSString *eol = [self.ending isEqual:@"Mixed"] ? @"LF" : self.ending;
    NSMutableData *out = [NSMutableData data];
    if (self.original && [self.content isEqualToString:text]) {
        [out appendData:self.original];
        eol = self.ending;
    } else {
        NSString *raw =
            [eol isEqual:@"LF"]
                ? text
                : [text stringByReplacingOccurrencesOfString:@"\n"
                                                  withString:[eol isEqual:@"CRLF"] ? @"\r\n" : @"\r"];
        NSStringEncoding enc = NSUTF8StringEncoding;
        if ([self.encoding isEqual:@"UTF-8 BOM"])
            [out appendBytes:"\xef\xbb\xbf" length:3];
        if ([self.encoding isEqual:@"UTF-16 LE"]) {
            [out appendBytes:"\xff\xfe" length:2];
            enc = NSUTF16LittleEndianStringEncoding;
        }
        if ([self.encoding isEqual:@"UTF-16 BE"]) {
            [out appendBytes:"\xfe\xff" length:2];
            enc = NSUTF16BigEndianStringEncoding;
        }
        NSData *bytes = [raw dataUsingEncoding:enc allowLossyConversion:NO];
        if (!bytes)
            return Fail(error, @"文字編碼失敗，未覆寫檔案。");
        [out appendData:bytes];
    }
    if (out.length > 64ULL * 1024 * 1024)
        return Fail(error, @"檔案超過 64 MB，請分割後再儲存。");
    NSFileManager *fm = NSFileManager.defaultManager;
    NSNumber *perms = [fm attributesOfItemAtPath:url.path error:NULL][NSFilePosixPermissions];
    if (![out writeToURL:url options:NSDataWritingAtomic error:error])
        return NO;
    if (perms || self.note)
        [fm setAttributes:@{NSFilePosixPermissions : perms ?: @0600} ofItemAtPath:url.path error:NULL];
    self.url = url;
    self.content = text;
    self.original = out;
    self.ending = eol;
    return YES;
}
@end

static NSArray<NSURL *> *filesAt(NSURL *dir, NSString *suffix) {
    NSArray *list = [NSFileManager.defaultManager
          contentsOfDirectoryAtURL:dir
        includingPropertiesForKeys:@[
            NSURLContentModificationDateKey, NSURLIsSymbolicLinkKey, NSURLIsRegularFileKey
        ]
                           options:NSDirectoryEnumerationSkipsHiddenFiles
                             error:NULL];
    NSMutableArray *files = [NSMutableArray array];
    for (NSURL *url in list) {
        NSNumber *link = nil, *regular = nil;
        [url getResourceValue:&link forKey:NSURLIsSymbolicLinkKey error:NULL];
        [url getResourceValue:&regular forKey:NSURLIsRegularFileKey error:NULL];
        if (!link.boolValue && regular.boolValue && [url.pathExtension.lowercaseString isEqual:suffix])
            [files addObject:url];
    }
    return [files sortedArrayUsingComparator:^NSComparisonResult(NSURL *a, NSURL *b) {
        NSDate *ad = nil, *bd = nil;
        [a getResourceValue:&ad forKey:NSURLContentModificationDateKey error:NULL];
        [b getResourceValue:&bd forKey:NSURLContentModificationDateKey error:NULL];
        return [bd compare:ad];
    }];
}
@implementation MEStore
- (instancetype)initWithRoot:(NSURL *)url {
    if ((self = [super init])) {
        _root = MECanonical(url);
        _notesURL = [_root URLByAppendingPathComponent:@"QuickNotes" isDirectory:YES];
        _recoveryURL = [_root URLByAppendingPathComponent:@"Recovery" isDirectory:YES];
        for (NSURL *dir in @[ _root, _notesURL, _recoveryURL ]) {
            [NSFileManager.defaultManager createDirectoryAtURL:dir
                                   withIntermediateDirectories:YES
                                                    attributes:@{NSFilePosixPermissions : @0700}
                                                         error:NULL];
        }
    }
    return self;
}
- (NSURL *)newNoteURL {
    NSDateFormatter *f = [NSDateFormatter new];
    f.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
    f.dateFormat = @"yyyy-MM-dd HH.mm.ss";
    NSString *name = [NSString stringWithFormat:@"%@-%@.md", [f stringFromDate:NSDate.date],
                                                [NSUUID.UUID.UUIDString substringToIndex:8]];
    return [_notesURL URLByAppendingPathComponent:name];
}
- (BOOL)isNote:(NSURL *)url {
    return [[MECanonical(url) URLByDeletingLastPathComponent].path isEqual:_notesURL.path] &&
           [url.pathExtension.lowercaseString isEqual:@"md"];
}
- (NSArray *)notesMatching:(NSString *)query {
    NSMutableArray *notes = [NSMutableArray array];
    for (NSURL *url in filesAt(_notesURL, @"md"))
        @autoreleasepool {
            NSString *text =
                [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:NULL] ?: @"";
            if (query.length && ![text localizedCaseInsensitiveContainsString:query] &&
                ![url.lastPathComponent localizedCaseInsensitiveContainsString:query])
                continue;
            NSDate *date = nil;
            [url getResourceValue:&date forKey:NSURLContentModificationDateKey error:NULL];
            NSString *snippet = [text
                substringWithRange:[text
                                       rangeOfComposedCharacterSequencesForRange:NSMakeRange(
                                                                                     0,
                                                                                     MIN(300,
                                                                                         text.length))]];
            [notes addObject:@{
                @"name" : url.lastPathComponent,
                @"path" : url.path,
                @"snippet" : snippet,
                @"modified" : @(date.timeIntervalSince1970 * 1000)
            }];
        }
    return notes;
}
- (NSURL *)recoveryPath:(NSString *)rid {
    NSUUID *valid = [[NSUUID alloc] initWithUUIDString:rid ?: @""];
    return valid ? [_recoveryURL URLByAppendingPathComponent:[valid.UUIDString
                                                                 stringByAppendingPathExtension:@"json"]]
                 : nil;
}
- (BOOL)keepRecovery:(NSDictionary *)draft error:(NSError **)error {
    NSURL *url = [self recoveryPath:draft[@"rid"]];
    if (!url)
        return Fail(error, @"無效的暫存檔識別碼");
    NSData *d = [NSJSONSerialization dataWithJSONObject:draft options:0 error:error];
    return d && [d writeToURL:url options:NSDataWritingAtomic error:error];
}
- (void)discardRecovery:(NSString *)rid {
    NSURL *url = [self recoveryPath:rid];
    if (url)
        [NSFileManager.defaultManager removeItemAtURL:url error:NULL];
}
- (NSArray *)recoveries {
    NSMutableArray *rows = [NSMutableArray array];
    for (NSURL *url in filesAt(_recoveryURL, @"json")) {
        NSData *d = [NSData dataWithContentsOfURL:url];
        id r = d ? [NSJSONSerialization JSONObjectWithData:d options:0 error:NULL] : nil;
        if ([r isKindOfClass:NSDictionary.class] && [r[@"content"] isKindOfClass:NSString.class] &&
            [r[@"rid"] isKindOfClass:NSString.class] &&
            [[self recoveryPath:r[@"rid"]].lastPathComponent isEqual:url.lastPathComponent])
            [rows addObject:r];
    }
    return rows;
}
@end
