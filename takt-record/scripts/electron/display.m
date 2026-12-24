// display <width> <height> <serial>
// One virtual display (CoreGraphics' CGVirtualDisplay) that exists only while this process runs. Prints its id.
// electron-app.mjs keeps one of these for every app it starts, so displays do not come and go while the user works.
#import <Cocoa/Cocoa.h>
#import <CoreGraphics/CoreGraphics.h>
@interface CGVirtualDisplayDescriptor : NSObject
@property(retain) NSString *name;
@property uint32_t maxPixelsWide, maxPixelsHigh, vendorID, productID, serialNum;
@property CGSize sizeInMillimeters;
@property(retain) dispatch_queue_t queue;
@property(copy) void (^terminationHandler)(id, id);
@end
@interface CGVirtualDisplayMode : NSObject
- (instancetype)initWithWidth:(uint32_t)w height:(uint32_t)h refreshRate:(double)r;
@end
@interface CGVirtualDisplaySettings : NSObject
@property uint32_t hiDPI;
@property(retain) NSArray *modes;
@end
@interface CGVirtualDisplay : NSObject
@property(readonly) uint32_t displayID;
- (instancetype)initWithDescriptor:(id)d;
- (BOOL)applySettings:(id)s;
@end

int main(int argc, char **argv) {
  @autoreleasepool {
    uint32_t w = argc > 1 ? atoi(argv[1]) : 2560, h = argc > 2 ? atoi(argv[2]) : 1440, serial = argc > 3 ? atoi(argv[3]) : 1;
    double right = 0, bottom = 0;
    CGDirectDisplayID ids[16];
    uint32_t n = 0;
    CGGetActiveDisplayList(16, ids, &n);
    for (uint32_t i = 0; i < n; i++) {
      CGRect r = CGDisplayBounds(ids[i]);
      if (CGRectGetMaxX(r) > right) { right = CGRectGetMaxX(r); bottom = CGRectGetMaxY(r); }
    }
    CGVirtualDisplayDescriptor *d = [NSClassFromString(@"CGVirtualDisplayDescriptor") new];
    if (!d) { fprintf(stderr, "CGVirtualDisplay is not available on this macOS\n"); return 2; }
    d.name = @"Takt record";
    d.maxPixelsWide = w; d.maxPixelsHigh = h;
    d.sizeInMillimeters = CGSizeMake(w * 0.233, h * 0.233);
    d.vendorID = 0x7A67; d.productID = 1; d.serialNum = serial;
    d.queue = dispatch_get_main_queue();
    d.terminationHandler = ^(id a, id b) {};
    CGVirtualDisplay *v = [[NSClassFromString(@"CGVirtualDisplay") alloc] initWithDescriptor:d];
    CGVirtualDisplaySettings *s = [NSClassFromString(@"CGVirtualDisplaySettings") new];
    s.hiDPI = 0;
    s.modes = @[[[NSClassFromString(@"CGVirtualDisplayMode") alloc] initWithWidth:w height:h refreshRate:60]];
    if (!v || ![v applySettings:s]) { fprintf(stderr, "could not create the virtual display\n"); return 1; }
    // Touching only the corner of the rightmost screen, so the user's pointer rarely crosses onto it.
    CGDisplayConfigRef c;
    CGBeginDisplayConfiguration(&c);
    CGConfigureDisplayOrigin(c, v.displayID, (int32_t)right, (int32_t)bottom - 1);
    CGCompleteDisplayConfiguration(c, kCGConfigureForAppOnly);
    printf("%u\n", v.displayID);
    fflush(stdout);
    CFRunLoopRun();
    (void)v;
  }
  return 0;
}
