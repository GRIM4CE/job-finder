// A one-page PDF of text drawn straight with pdfkit, in the resume's body fonts.
import path from "node:path";
import PDFDocument from "pdfkit";
import { NO_SHAPING, type TextStyle } from "../layout-measures.ts";

export const BODY_FONTS = ["ibm-plex-sans-regular", "ibm-plex-sans-semi-bold"];

const FEATURES = NO_SHAPING as unknown as PDFKit.Mixins.OpenTypeFeatures[];
const FONT_FOLDER = "../../../design-system/fonts";
const BASELINE = 100;

export function newPage() {
  const document = new PDFDocument({ font: "" });
  for (const font of BODY_FONTS) {
    const file = path.join(import.meta.dirname, FONT_FOLDER, `${font}.ttf`);
    document.registerFont(font, file);
  }
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const widthOf = (text: string, { font, size }: TextStyle) =>
    document
      .font(font)
      .fontSize(size)
      .widthOfString(text, { features: FEATURES });
  const write = (text: string, { font, size }: TextStyle, x: number) => {
    document.font(font).fontSize(size).text(text, x, BASELINE, {
      lineBreak: false,
      baseline: "alphabetic",
      features: FEATURES,
    });
  };
  const end = () =>
    new Promise<Buffer>((resolve) => {
      document.on("end", () => {
        resolve(Buffer.concat(chunks));
      });
      document.end();
    });
  return { widthOf, write, end };
}
