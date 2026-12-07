/**
 * Chromium with a fake camera: its test pattern, or the Y4M `file` it plays in a loop. On macOS
 * the pose model runs on the real GPU; elsewhere (CI) headless Chromium renders in software.
 */
export const cameraArgs = (file?: string): string[] => [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
  ...(process.platform === 'darwin'
    ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] : []),
  ...(file ? [`--use-file-for-fake-video-capture=${file}`] : []),
];
