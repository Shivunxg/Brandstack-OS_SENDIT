import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Script from "next/script";
import { getStore } from "@/lib/api";

type Props = {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const store = await getStore(slug);
  if (!store) return {};
  return {
    title:       store.metaTitle ?? store.name,
    description: store.metaDescription ?? store.description,
  };
}

export default async function StoreLayout({ children, params }: Props) {
  const { slug } = await params;
  const store = await getStore(slug);
  if (!store) notFound();

  if (!store.isLive) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 text-center gap-4">
        {store.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={store.logoUrl} alt={store.name} className="h-14 w-auto object-contain mb-2" />
        )}
        <h1 className="text-2xl font-bold text-gray-900">{store.name}</h1>
        <p className="text-gray-500 text-sm max-w-xs">
          We&apos;re getting things ready. Check back soon!
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Inject Meta Pixel if configured */}
      {store.metaPixelId && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`
            !function(f,b,e,v,n,t,s)
            {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
            n.callMethod.apply(n,arguments):n.queue.push(arguments)};
            if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
            n.queue=[];t=b.createElement(e);t.async=!0;
            t.src=v;s=b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t,s)}(window, document,'script',
            'https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', '${store.metaPixelId}');
            fbq('track', 'PageView');
          `}
        </Script>
      )}
      {/* GA4 */}
      {store.ga4MeasurementId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${store.ga4MeasurementId}`}
            strategy="afterInteractive"
          />
          <Script id="ga4" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${store.ga4MeasurementId}');
            `}
          </Script>
        </>
      )}
      {children}
    </>
  );
}
