#import "Files.h"
@interface MEQuick : NSPanel <NSTextViewDelegate>
@property (nonatomic, strong) NSTextView *editor;
@property (nonatomic, strong) MEFile *draft;
@property (nonatomic, strong) MEStore *store;
@property (nonatomic, copy) void (^onCommit)(NSURL *url, BOOL expand);
- (instancetype)initWithStore:(MEStore *)store;
- (void)toggle;
- (BOOL)finish:(BOOL)expand;
- (void)showNote;
@end
