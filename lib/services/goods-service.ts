import type { SupportedLanguage } from "@/lib/i18n/languages";
import { goodsRepository } from "@/lib/repositories/goods-repository";
import { translateMasterRecord } from "@/lib/services/translation-trigger-service";
import { writeRecordChangeHistory } from "@/lib/api/record-change-history";

import { withLocalPg } from "@/lib/db/local-postgres";
import { ApiClientError } from "@/lib/api/response";

// A six-digit HS classification may be used by more than one goods record.
function isSharedHsCode(code: string) {
  return /^\d{6}$/.test(code);
}

async function goodsNameExists(goodsName: string, excludeId?: string) {
  const name = goodsName.trim();
  const normalized = name.toLowerCase();
  const { goods } = await goodsRepository.search({ query: name, limit: 250 });
  return goods.some((row) => row.id !== excludeId && row.goods_name.trim().toLowerCase() === normalized);
}

function duplicateGoodsNameError(goodsName: string) {
  return new ApiClientError(`Goods name "${goodsName.trim()}" is already in use.`, { status: 409, code: "GOODS_NAME_DUPLICATE" });
}

function duplicateChsCodeError(chsCode: string) {
  return new ApiClientError(`CHS Code "${chsCode}" is already in use.`, { status: 409, code: "GOODS_CHS_DUPLICATE" });
}

async function nextGoodsChsCode(): Promise<string> {
  const code = await withLocalPg(async (sql) => {
    const [row] = await sql`select public.next_entity_serial('global', 'GLOBAL', 'goods_chs', 'GOODS') as s`;
    return row?.s ? String(row.s) : null;
  });
  if (!code) throw new Error("Could not allocate a goods CHS code.");
  return code;
}

export type GoodsMasterInput = {
  chsCode?: string | null;
  goodsName: string;
  originCountryId?: string | null;
  originalLanguage: SupportedLanguage;
  minStockLevel?: number | null;
  reorderLevel?: number | null;
  barcode?: string | null;
  barcodeType?: string | null;
  initialVariation?: {
    size: string;
    brand: string;
    variety?: string | null;
    extraDetails?: string | null;
  } | null;
};

export type GoodsVariationInput = {
  goodsId: string;
  size: string;
  brand: string;
  variety?: string | null;
  extraDetails?: string | null;
  originalLanguage?: SupportedLanguage;
};

export class GoodsService {
  async search(input: { query?: string | null; limit?: number }) {
    return await goodsRepository.search(input);
  }

  async getById(id: string) {
    const goods = await goodsRepository.getById(id);
    return { goods };
  }

  async create(input: GoodsMasterInput, actorId?: string | null) {
    const chsCode = input.chsCode?.trim() || (await nextGoodsChsCode());
    if (await goodsNameExists(input.goodsName)) {
      throw duplicateGoodsNameError(input.goodsName);
    }
    if (!isSharedHsCode(chsCode) && await goodsRepository.checkChsCodeExists(chsCode)) {
      throw duplicateChsCodeError(chsCode);
    }

    const goodsId = await goodsRepository.create({
      chsCode,
      goodsName: input.goodsName,
      originCountryId: input.originCountryId,
      originalLanguageCode: input.originalLanguage,
      createdBy: actorId,
      minStockLevel: input.minStockLevel,
      reorderLevel: input.reorderLevel,
      barcode: input.barcode,
      barcodeType: input.barcodeType
    });

    await this.upsertMasterTranslations(goodsId, input.goodsName, input.originalLanguage, actorId ?? null);

    const current = await goodsRepository.getById(goodsId);
    await writeRecordChangeHistory({
      recordTable: "goods",
      recordId: goodsId,
      action: "create",
      actorId: actorId ?? null,
      countryId: current?.origin_country_id ?? input.originCountryId ?? null,
      beforeData: null,
      afterData: current ?? null
    });

    if (input.initialVariation) {
      await this.createVariation(
        {
          goodsId,
          size: input.initialVariation.size,
          brand: input.initialVariation.brand,
          variety: input.initialVariation.variety ?? null,
          extraDetails: input.initialVariation.extraDetails ?? null
        },
        actorId
      );
    }

    return goodsId;
  }

  async update(
    id: string,
    input: {
      chsCode?: string;
      goodsName?: string;
      originCountryId?: string | null;
      isActive?: boolean;
      originalLanguage?: SupportedLanguage;
      minStockLevel?: number | null;
      reorderLevel?: number | null;
      barcode?: string | null;
      barcodeType?: string | null;
    },
    actorId?: string | null
  ) {
    const before = await goodsRepository.getById(id);
    const code = input.chsCode?.trim();
    if (code && code !== before?.chs_code && !isSharedHsCode(code) && await goodsRepository.checkChsCodeExists(code, id)) {
      throw duplicateChsCodeError(code);
    }
    const name = input.goodsName?.trim();
    const changedName = name && name !== before?.goods_name?.trim() ? name : undefined;
    if (changedName && changedName.toLowerCase() !== before?.goods_name?.trim().toLowerCase() &&
        await goodsNameExists(changedName, id)) {
      throw duplicateGoodsNameError(changedName);
    }
    await goodsRepository.update(id, {
      chsCode: input.chsCode,
      goodsName: changedName,
      originCountryId: input.originCountryId,
      isActive: input.isActive,
      minStockLevel: input.minStockLevel,
      reorderLevel: input.reorderLevel,
      barcode: input.barcode,
      barcodeType: input.barcodeType
    });
    const after = await goodsRepository.getById(id);

    await writeRecordChangeHistory({
      recordTable: "goods",
      recordId: id,
      action: "update",
      actorId: actorId ?? null,
      countryId: after?.origin_country_id ?? before?.origin_country_id ?? null,
      beforeData: before ?? null,
      afterData: after ?? null
    });

    if (changedName) {
      await this.upsertMasterTranslations(
        id,
        changedName,
        input.originalLanguage || "en",
        actorId ?? null
      );
    }
  }

  async softDelete(id: string, actorId?: string | null) {
    const before = await goodsRepository.getById(id);
    await goodsRepository.softDelete(id);
    await writeRecordChangeHistory({
      recordTable: "goods",
      recordId: id,
      action: "delete",
      actorId: actorId ?? null,
      beforeData: before ?? null,
      afterData: { deleted_at: new Date().toISOString() },
      countryId: before?.origin_country_id ?? null
    });
  }

  // --- Variation Service Actions ---

  async createVariation(input: GoodsVariationInput, actorId?: string | null) {
    const variationId = await goodsRepository.createVariation({
      goodsId: input.goodsId,
      size: input.size,
      brand: input.brand,
      variety: input.variety,
      extraDetails: input.extraDetails,
      createdBy: actorId
    });

    // Translate brand, variety, extraDetails
    await this.upsertVariationTranslations(variationId, input.brand, input.variety, input.extraDetails, actorId ?? null, input.originalLanguage);
    const current = await goodsRepository.getById(input.goodsId);
    const variation = current?.variations?.find((item: any) => item.id === variationId) ?? null;
    await writeRecordChangeHistory({
      recordTable: "goods_variations",
      recordId: variationId,
      action: "create",
      actorId: actorId ?? null,
      countryId: current?.origin_country_id ?? null,
      beforeData: null,
      afterData: variation ?? { goods_id: input.goodsId, size: input.size, brand: input.brand, variety: input.variety, extra_details: input.extraDetails }
    });
    return variationId;
  }

  async updateVariation(
    id: string,
    input: {
      goodsId?: string;
      size?: string;
      brand?: string;
      variety?: string | null;
      extraDetails?: string | null;
      isActive?: boolean;
      originalLanguage?: SupportedLanguage;
    },
    actorId?: string | null
  ) {
    let targetGoodsId = input.goodsId || "";
    if (!targetGoodsId) {
      const foundGoodsId = await withLocalPg(async (sql) => {
        const rows = await sql`SELECT goods_id FROM public.goods_variations WHERE id = ${id}::uuid LIMIT 1`;
        return (rows[0]?.goods_id as string | undefined) ?? "";
      });
      if (foundGoodsId) targetGoodsId = foundGoodsId;
    }

    const beforeGoods = targetGoodsId ? await goodsRepository.getById(targetGoodsId) : null;
    const before = beforeGoods?.variations?.find((item: any) => item.id === id) ?? null;
    await goodsRepository.updateVariation(id, { ...input, goodsId: targetGoodsId });
    const afterGoods = targetGoodsId ? await goodsRepository.getById(targetGoodsId) : null;
    const after = afterGoods?.variations?.find((item: any) => item.id === id) ?? null;

    await writeRecordChangeHistory({
      recordTable: "goods_variations",
      recordId: id,
      action: "update",
      actorId: actorId ?? null,
      countryId: afterGoods?.origin_country_id ?? beforeGoods?.origin_country_id ?? null,
      beforeData: before ?? null,
      afterData: after ?? null
    });

    if (input.brand || input.variety || input.extraDetails) {
      await this.upsertVariationTranslations(id, input.brand || "", input.variety || "", input.extraDetails || "", actorId ?? null, input.originalLanguage);
    }
  }

  async softDeleteVariation(id: string) {
    await goodsRepository.softDeleteVariation(id);
    await writeRecordChangeHistory({
      recordTable: "goods_variations",
      recordId: id,
      action: "delete",
      beforeData: null,
      afterData: { deleted_at: new Date().toISOString() }
    });
  }

  // --- Helper Methods ---

  private async upsertMasterTranslations(goodsId: string, goodsName: string, lang: SupportedLanguage, actorId: string | null) {
    if (!goodsName || !goodsName.trim()) return;
    await translateMasterRecord("goods", goodsId, { goods_name: goodsName }, lang, actorId);
  }

  private async upsertVariationTranslations(variationId: string, brand: string, variety: string | null | undefined, extraDetails: string | null | undefined, actorId: string | null, lang?: SupportedLanguage) {
    await translateMasterRecord(
      "goods_variations",
      variationId,
      {
        brand: brand || "",
        variety: variety || "",
        extra_details: extraDetails || ""
      },
      lang || "en",
      actorId
    );
  }
}

export const goodsService = new GoodsService();
