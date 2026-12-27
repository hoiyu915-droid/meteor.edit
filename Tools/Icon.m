#import <AppKit/AppKit.h>
static void render(int pixels, NSString *file) {
    NSBitmapImageRep *b = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
                                                                  pixelsWide:pixels
                                                                  pixelsHigh:pixels
                                                               bitsPerSample:8
                                                             samplesPerPixel:4
                                                                    hasAlpha:YES
                                                                    isPlanar:NO
                                                              colorSpaceName:NSCalibratedRGBColorSpace
                                                                 bytesPerRow:0
                                                                bitsPerPixel:0];
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithBitmapImageRep:b];
    NSAffineTransform *a = [NSAffineTransform transform];
    [a scaleBy:pixels / 1024.];
    [a concat];
    NSBezierPath *bg = [NSBezierPath bezierPathWithRoundedRect:NSMakeRect(98, 98, 828, 828)
                                                       xRadius:190
                                                       yRadius:190];
    NSShadow *shadow = [NSShadow new];
    shadow.shadowBlurRadius = pixels * .022;
    shadow.shadowColor = [NSColor colorWithWhite:0 alpha:.26];
    shadow.shadowOffset = NSMakeSize(0, -pixels * .013);
    [NSGraphicsContext saveGraphicsState];
    [shadow set];
    [NSColor.orangeColor setFill];
    [bg fill];
    [NSGraphicsContext restoreGraphicsState];
    NSGradient *g = [[NSGradient alloc]
        initWithStartingColor:[NSColor colorWithSRGBRed:1 green:.594 blue:.28 alpha:1]
                  endingColor:[NSColor colorWithSRGBRed:.826 green:.219 blue:.087 alpha:1]];
    [g drawInBezierPath:bg angle:-75];
    [[NSColor colorWithWhite:1 alpha:.30] setStroke];
    bg.lineWidth = 3;
    [bg stroke];
    NSBezierPath *line = [NSBezierPath bezierPath];
    line.lineWidth = 68;
    line.lineCapStyle = NSLineCapStyleRound;
    line.lineJoinStyle = NSLineJoinStyleRound;
    [line moveToPoint:NSMakePoint(364, 639)];
    [line lineToPoint:NSMakePoint(235, 512)];
    [line lineToPoint:NSMakePoint(364, 385)];
    [line moveToPoint:NSMakePoint(660, 639)];
    [line lineToPoint:NSMakePoint(789, 512)];
    [line lineToPoint:NSMakePoint(660, 385)];
    [line moveToPoint:NSMakePoint(581, 758)];
    [line lineToPoint:NSMakePoint(443, 266)];
    shadow.shadowBlurRadius = pixels * .012;
    shadow.shadowColor = [NSColor colorWithSRGBRed:.46 green:.09 blue:0 alpha:.28];
    shadow.shadowOffset = NSMakeSize(0, -pixels * .008);
    [shadow set];
    [NSColor.whiteColor setStroke];
    [line stroke];
    [NSGraphicsContext restoreGraphicsState];
    [[b representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file
                                                                          atomically:YES];
}
int main(int argc, const char **argv) {
    @autoreleasepool {
        for (NSNumber *n in @[ @16, @32, @128, @256, @512 ]) {
            for (int s = 1; s <= 2; s++) {
                NSString *f = [NSString
                    stringWithFormat:@"%@/icon_%@x%@%@.png", @(argv[1]), n, n, s == 2 ? @"@2x" : @""];
                render(n.intValue * s, f);
            }
        }
    }
    return 0;
}
