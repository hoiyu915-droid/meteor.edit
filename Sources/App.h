#import "Quick.h"
#import <WebKit/WebKit.h>
#import <Carbon/Carbon.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

@interface MEApp : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate>
@property (strong) NSWindow *window;
@property (strong) WKWebView *web;
@property (strong) NSStatusItem *status;
@property (strong) MEQuick *quick;
@property (strong) MEStore *store;
@property (strong) NSMutableDictionary<NSString *, MEFile *> *opened;
@property (strong) NSMutableSet<NSString *> *permitted;
@property (strong) NSMutableArray<NSDictionary *> *queue;
@property (strong) NSMutableArray<NSString *> *recent;
@property (strong) NSURL *folder;
@property (strong) NSURL *entry;
@property (strong) NSDictionary *preferences;
@property BOOL ready, closing, quitting, registeredKey;
@property EventHotKeyRef hotKey;
@property EventHandlerRef hotHandler;
- (void)show;
- (void)send:(NSDictionary *)event;
- (void)command:(NSString *)name;
- (void)receiveURLs:(NSArray<NSURL *> *)urls;
- (void)endClose:(BOOL)ok;
- (void)showQuick;
- (void)updateAppearance;
- (void)startTests;
@end

@interface MEApp (Bridge) <WKScriptMessageHandlerWithReply>
- (void)updateRecent:(NSURL *)url;
- (NSDictionary *)chooseFolder:(NSURL *)url;
@end
