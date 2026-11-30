import { describe, expect, it, vi } from "vitest";
import { goodsService } from "@/lib/services/goods-service";
import { translateMasterRecord } from "@/lib/services/translation-trigger-service";
import { trustedStoredTranslation } from "@/lib/i18n/localize-records";
import { goodsRepository } from "@/lib/repositories/goods-repository";

vi.mock("@/lib/repositories/goods-repository", () => {
  return {
    goodsRepository: {
      checkChsCodeExists: vi.fn(),
      search: vi.fn(async () => ({ goods: [], limit: 250 })),
      create: vi.fn(),
      createVariation: vi.fn(),
      update: vi.fn(),
      getById: vi.fn(async () => ({ id: "mocked-goods-id", variations: [{ id: "mocked-variation-id" }] }))
    }
  };
});

vi.mock("@/lib/supabase/admin", () => {
  return {
    createSupabaseAdminClient: vi.fn(() => ({
      from: vi.fn(() => ({
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn(() => ({
                  select: vi.fn(() => ({
                    data: [],
                    error: null
                  }))
                }))
              }))
            }))
          }))
        })),
        insert: vi.fn(() => ({
          error: null
        }))
      }))
    }))
  };
});

vi.mock("@/lib/api/record-change-history", () => ({
  writeRecordChangeHistory: vi.fn(async () => {})
}));

vi.mock("@/lib/services/translation-trigger-service", () => ({
  translateMasterRecord: vi.fn(async () => {})
}));

describe("Goods variations service layer", () => {
  it("prevents registering duplicate CHS codes", async () => {
    vi.mocked(goodsRepository.checkChsCodeExists).mockResolvedValueOnce(true);

    await expect(
      goodsService.create({
        chsCode: "0802.12.00",
        goodsName: "Almonds",
        originalLanguage: "en"
      })
    ).rejects.toThrow('CHS Code "0802.12.00" is already in use.');

    expect(goodsRepository.checkChsCodeExists).toHaveBeenCalledWith("0802.12.00");
  });

  it("calls repository correctly when CHS code is unique", async () => {
    vi.mocked(goodsRepository.checkChsCodeExists).mockResolvedValueOnce(false);
    vi.mocked(goodsRepository.create).mockResolvedValueOnce("mocked-goods-id");

    const goodsId = await goodsService.create(
      {
        chsCode: "0802.12.00",
        goodsName: "Almonds",
        originalLanguage: "en"
      },
      "actor-123"
    );

    expect(goodsId).toBe("mocked-goods-id");
    expect(goodsRepository.create).toHaveBeenCalledWith({
      chsCode: "0802.12.00",
      goodsName: "Almonds",
      originalLanguageCode: "en",
      createdBy: "actor-123"
    });
  });

  it("allows two different products to share a six-digit HS code", async () => {
    vi.mocked(goodsRepository.checkChsCodeExists).mockClear();
    vi.mocked(goodsRepository.create).mockResolvedValueOnce("matpe").mockResolvedValueOnce("mung");

    await expect(goodsService.create({ chsCode: "071331", goodsName: "Black Matpe", originalLanguage: "en" })).resolves.toBe("matpe");
    await expect(goodsService.create({ chsCode: "071331", goodsName: "Green Mung Beans", originalLanguage: "en" })).resolves.toBe("mung");
    expect(goodsRepository.checkChsCodeExists).not.toHaveBeenCalled();
  });

  it("rejects an existing name even if the HS code is different", async () => {
    vi.mocked(goodsRepository.search).mockResolvedValueOnce({
      goods: [{ id: "pistachio", goods_name: "pistachio kernel" }] as Awaited<ReturnType<typeof goodsRepository.search>>["goods"],
      limit: 250
    });

    await expect(goodsService.create({ chsCode: "080252", goodsName: "Pistachio Kernel", originalLanguage: "en" }))
      .rejects.toMatchObject({ code: "GOODS_NAME_DUPLICATE" });
  });

  it("creates variations successfully", async () => {
    vi.mocked(goodsRepository.createVariation).mockResolvedValueOnce("mocked-variation-id");

    const variationId = await goodsService.createVariation(
      {
        goodsId: "mocked-goods-id",
        size: "22/24",
        brand: "Brand A"
      },
      "actor-123"
    );

    expect(variationId).toBe("mocked-variation-id");
    expect(goodsRepository.createVariation).toHaveBeenCalledWith({
      goodsId: "mocked-goods-id",
      size: "22/24",
      brand: "Brand A",
      createdBy: "actor-123"
    });
  });
});

describe("Goods name protection", () => {
  it("does not rewrite the name or the translations on a threshold-only edit", async () => {
    vi.mocked(translateMasterRecord).mockClear();
    const saved = { id: "walnut", goods_name: "Walnut Kernel" } as Awaited<ReturnType<typeof goodsRepository.getById>>;
    vi.mocked(goodsRepository.getById).mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
    await goodsService.update("walnut", { goodsName: " Walnut Kernel ", minStockLevel: 5 }, "actor");
    expect(goodsRepository.update).toHaveBeenLastCalledWith("walnut", expect.objectContaining({ goodsName: undefined, minStockLevel: 5 }));
    expect(translateMasterRecord).not.toHaveBeenCalled();
  });

  it("rejects guessed and stale translations of a goods name", () => {
    const row = {
      original_text: "Walnut Kernel", english_text: "Walnut Kernel",
      arabic_text: "لب الجوز", urdu_text: "اخروٹ کی گری", persian_text: "مغز گردو", pashto_text: "د غوزانو مغز",
      translation_status: "complete", source: "auto", translated_by_engine: "machine_translation",
    };
    expect(trustedStoredTranslation("goods", "goods_name", "Walnut Kernel", row, "ur")).toBeNull();
    const reviewed = { ...row, source: "manual" };
    expect(trustedStoredTranslation("goods", "goods_name", "Walnut In Shell", reviewed, "ur")).toBeNull();
    expect(trustedStoredTranslation("goods", "goods_name", "Walnut Kernel", reviewed, "ur")).toBe(row.urdu_text);
  });
});
