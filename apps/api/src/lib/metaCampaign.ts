const META_GRAPH = "https://graph.facebook.com/v21.0";

export { META_GRAPH };

export function buildMetaCampaignConfig(
  body: { name: string; template: string; dailyBudget: number; platform: string },
  pixelId: string | null,
) {
  const templateConfigs: Record<string, Record<string, unknown>> = {
    advantage_plus: {
      name:                  body.name,
      objective:             "OUTCOME_SALES",
      status:                "ACTIVE",
      special_ad_categories: [],
    },
    catalog_retarget: {
      name:                  body.name,
      objective:             "OUTCOME_SALES",
      status:                "ACTIVE",
      special_ad_categories: [],
    },
    lookalike: {
      name:                  body.name,
      objective:             "OUTCOME_SALES",
      status:                "ACTIVE",
      special_ad_categories: [],
    },
  };

  return templateConfigs[body.template] ?? templateConfigs["advantage_plus"];
}
