/**
 * Loaded into the recorded app with NODE_OPTIONS=--require. In Electron's main process it opens every window on the
 * virtual display, muted and without activating the app (Electron's show() would take the user's keyboard). It does
 * nothing in other processes. The app's own code is not changed.
 */
if (process.type === 'browser' && process.env.TAKT_DISPLAY_ID) {
  // The native constructor reads `show` through the prototype chain, so windows are created hidden.
  const hide = () => Object.defineProperty(Object.prototype, 'show', { value: false, configurable: true, writable: true, enumerable: false })
  hide()
  // 'electron' is not registered yet at --require time.
  setImmediate(() => {
    const { app, screen } = require('electron')
    app.on('browser-window-created', (_e, w) => {
      delete Object.prototype.show
      const display = screen.getAllDisplays().find((d) => String(d.id) === process.env.TAKT_DISPLAY_ID)
      if (!display) return app.exit(3)
      w.show = () => w.showInactive()
      w.focus = () => {}
      w.webContents.setAudioMuted(true)
      w.setBounds(display.workArea)
      w.showInactive()
    })
  })
}
