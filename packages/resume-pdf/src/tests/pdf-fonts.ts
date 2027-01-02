// Each text of a PDF's first page with the font it is drawn in, as read back.
import { getDocumentProxy } from "unpdf";

export async function fontsOfPdf(pdf: Uint8Array): Promise<string[][]> {
  // Without its extra properties a font has no name.
  const document = await getDocumentProxy(new Uint8Array(pdf), {
    fontExtraProperties: true,
  });
  try {
    const page = await document.getPage(1);
    // The fonts are known by name only once the page's operators are read.
    await page.getOperatorList();
    const { items } = await page.getTextContent();
    return items.flatMap((item) => {
      if (!("str" in item) || item.str.trim() === "") {
        return [];
      }
      const font = page.commonObjs.get(item.fontName) as { name: string };
      return [[item.str.trim(), font.name.replace(/^.*\+/, "")]];
    });
  } finally {
    await document.loadingTask.destroy();
  }
}
