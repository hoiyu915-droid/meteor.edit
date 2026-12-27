#import <Cocoa/Cocoa.h>
extern NSString *const MEErrorDomain;
NSError *MEError(NSString *message);
NSURL *MECanonical(NSURL *url);
@interface MEFile : NSObject
@property (copy) NSURL *url;
@property (copy) NSString *content;
@property (copy) NSString *encoding;
@property (copy) NSString *ending;
@property (copy) NSData *original;
@property (nonatomic) BOOL note;
+ (instancetype)read:(NSURL *)url error:(NSError **)error;
- (NSDictionary *)metadata;
- (NSDictionary *)payload;
- (BOOL)changedOutside;
- (BOOL)save:(NSString *)text to:(NSURL *)url error:(NSError **)error;
@end

@interface MEStore : NSObject
@property (readonly, copy) NSURL *root;
@property (readonly, copy) NSURL *notesURL;
@property (readonly, copy) NSURL *recoveryURL;
- (instancetype)initWithRoot:(NSURL *)url;
- (NSURL *)newNoteURL;
- (BOOL)isNote:(NSURL *)url;
- (NSArray *)notesMatching:(NSString *)query;
- (NSArray *)recoveries;
- (BOOL)keepRecovery:(NSDictionary *)draft error:(NSError **)error;
- (void)discardRecovery:(NSString *)uuid;
@end
