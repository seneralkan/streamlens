import { describe, expect, it } from "vitest";
import { serdeLabel } from "./format";
import { translate, type Locale } from "./i18n";

const tFor = (locale: Locale) => (key: string) => translate(locale, key);

describe("serdeLabel", () => {
  it("localises the auto option per UI language", () => {
    expect(serdeLabel("auto", tFor("en"))).toBe("Auto");
    expect(serdeLabel("auto", tFor("tr"))).toBe("Otomatik");
  });

  it("keeps format names untranslated", () => {
    expect(serdeLabel("json", tFor("tr"))).toBe("JSON");
    expect(serdeLabel("avro", tFor("en"))).toBe("Avro");
  });
});
