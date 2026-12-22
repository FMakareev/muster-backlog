// The one thing used from Electron, whose own types are not installed.
declare module "electron" {
  export const shell: { openPath(path: string): Promise<string> };
}
