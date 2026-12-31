// For type checks inside this package. The web app has its own declaration from
// Next.js.
declare module "*.module.scss" {
  const classNames: Readonly<Record<string, string>>;
  export = classNames;
}
