// Auto-attributes an order to an AdCampaign using two signals (priority order):
//   1. utmCampaign string matches an AdCampaign.name in the same store
//   2. customer phone appears in a recent WhatsApp broadcast that has a campaign linked
// Called after order creation when adCampaignId is not explicitly set.

type Db = {
  adCampaign: { findFirst: Function };
  whatsappBroadcastRecipient: { findFirst: Function };
  order: { update: Function };
};

const BROADCAST_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export async function autoLinkCampaign(
  db: Db,
  storeId: string,
  orderId: string,
  utmCampaign: string | null | undefined,
  phone: string | null | undefined
): Promise<void> {
  // Priority 1: UTM campaign name → AdCampaign.name exact match
  if (utmCampaign) {
    const campaign = await db.adCampaign.findFirst({
      where: { storeId, name: utmCampaign },
      select: { id: true },
    });
    if (campaign) {
      await db.order.update({ where: { id: orderId }, data: { adCampaignId: campaign.id } });
      return;
    }
  }

  // Priority 2: Phone → most recent WhatsApp broadcast recipient with a linked campaign
  if (phone) {
    const cutoff = new Date(Date.now() - BROADCAST_LOOKBACK_MS);
    const recipient = await db.whatsappBroadcastRecipient.findFirst({
      where: {
        phone,
        sentAt: { gte: cutoff },
        broadcast: {
          storeId,
          adCampaignId: { not: null },
        },
      },
      orderBy: { sentAt: "desc" },
      select: { broadcast: { select: { adCampaignId: true } } },
    });
    if (recipient?.broadcast?.adCampaignId) {
      await db.order.update({
        where: { id: orderId },
        data: { adCampaignId: recipient.broadcast.adCampaignId },
      });
    }
  }
}
