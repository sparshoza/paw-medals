// Type-check entry only. Metro and jest pick share.native.ts or share.web.ts by platform;
// both export the same functions as this file.
export * from "./share.web";
