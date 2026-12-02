import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/axios';
import Accordion from '../components/Accordion';
import { Shield, ArrowLeft } from 'lucide-react';

const PrivacyPolicyPage = () => {
  const { data: shopInfo } = useQuery({
    queryKey: ['shop-info'],
    queryFn: () => api.get('/shop-info').then((res) => res.data.shop),
  });

  const contactEmail = shopInfo?.email || 'concierge@urban.street';
  const contactAddress = shopInfo?.address || 'Flagship Store, Mumbai, India';
  const brandName = shopInfo?.name || 'URBAN';

  const sections = [
    {
      title: '01 . Information We Collect',
      body: (
        <div className="space-y-4">
          <p>
            When you browse, create an account, or place an order with {brandName}, we collect only the information
            necessary to authenticate your identity, fulfill orders, and provide delivery updates:
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Account &amp; Identity Data:</strong> Your name, email address, phone number, and Firebase
              authentication identifier (including Google profile details if you choose Google Sign-In).
            </li>
            <li>
              <strong>Order &amp; Logistics Data:</strong> Delivery address (street, city, state/province, postal code,
              country), ordered garments, selected sizes/colors, payment method (Cash on Delivery or Digital Transfer),
              delivery verification status, and optional order notes.
            </li>
            <li>
              <strong>Customer Reviews:</strong> Ratings and written reviews you choose to submit for purchased items.
            </li>
          </ul>
        </div>
      ),
    },
    {
      title: '02 . How We Use Your Data',
      body: (
        <ul className="list-disc pl-6 space-y-2">
          <li>Authenticating your customer session securely via Firebase Authentication.</li>
          <li>Processing orders, managing garment inventory, and coordinating physical delivery.</li>
          <li>
            Sending transactional WhatsApp notifications (via Twilio) for order confirmation, tracking links, and
            cancellation alerts to your provided phone number and our shopkeeper operations team.
          </li>
          <li>Allowing you to inspect your order history, verify delivery integrity, and publish product reviews.</li>
        </ul>
      ),
    },
    {
      title: '03 . Third-Party Infrastructure & Subprocessors',
      body: (
        <div className="space-y-4">
          <p>
            We rely on trusted infrastructure providers strictly to operate the boutique. We never sell or rent your
            personal information to third-party advertisers:
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Google Firebase &amp; Google OAuth:</strong> Customer authentication, session verification, and
              basic Firebase Analytics.
            </li>
            <li>
              <strong>MongoDB:</strong> Encrypted cloud database storage for customer profiles, catalog records, and
              order history.
            </li>
            <li>
              <strong>Twilio (WhatsApp Business):</strong> Automated order and shipment tracking notifications sent to
              the phone number you provide at checkout.
            </li>
            <li>
              <strong>Amazon Web Services (S3):</strong> Hosting product and atelier gallery imagery.
            </li>
            <li>
              <strong>Google Maps &amp; OpenStreetMap (Nominatim):</strong> Rendering our boutique location map and
              directions on the Contact page.
            </li>
          </ul>
        </div>
      ),
    },
    {
      title: '04 . Local Storage & Session Persistence',
      body: (
        <p>
          Our storefront uses browser <code>localStorage</code> to keep your shopping bag intact between visits and to
          maintain your authenticated session token (<code>cart</code>, <code>customer</code>, and{' '}
          <code>customerToken</code>). Signing out clears your authentication and cart data from local storage.
        </p>
      ),
    },
    {
      title: '05 . Data Retention & Your Rights',
      body: (
        <div className="space-y-4">
          <p>
            Order records and verification logs are retained as needed for fulfillment, dispute resolution, and
            accounting obligations. You may request access to, correction of, or deletion of your personal profile by
            contacting our Atelier directly.
          </p>
          <p>
            If you cancel an unshipped order, your inventory reservation is released and our fulfillment team is
            notified immediately.
          </p>
        </div>
      ),
    },
    {
      title: '06 . Atelier Contact & Governance',
      body: (
        <div className="space-y-2">
          <p>
            For any privacy questions, data deletion requests, or delivery discrepancies, reach our stewardship team:
          </p>
          <p>
            <strong>Brand:</strong> {brandName} Atelier
          </p>
          <p>
            <strong>Email:</strong>{' '}
            <a href={`mailto:${contactEmail}`} className="underline text-ink hover:text-accent">
              {contactEmail}
            </a>
          </p>
          <p>
            <strong>Location:</strong> {contactAddress}
          </p>
        </div>
      ),
    },
  ];

  return (
    <div className="bg-canvas geometric-grid min-h-screen section-quiet px-6 sm:px-12 lg:px-24 pb-32">
      <div className="bg-grain opacity-[0.03]" />

      <div className="max-w-4xl mx-auto pt-28 md:pt-36 relative z-10">
        <div className="mb-16">
          <Link to="/" className="text-whisper inline-flex items-center gap-3 opacity-60 hover:opacity-100 transition-opacity mb-10 interactive">
            <ArrowLeft size={12} /> Return to Atelier
          </Link>

          <div className="flex items-center gap-4 mb-6">
            <Shield size={14} className="text-accent" />
            <p className="text-whisper text-accent">Sovereign . Covenant</p>
          </div>

          <h1 className="logo-heritage text-5xl sm:text-6xl md:text-7xl text-ink leading-none mb-8">
            Privacy Charter
          </h1>

          <p className="font-body text-ink/70 text-sm leading-relaxed max-w-2xl">
            Transparency in craft extends to how we steward your personal data. This Charter details what{' '}
            {brandName} collects, why it is required, and how it is protected across every touchpoint.
          </p>
          <p className="text-whisper text-[9px] opacity-40 mt-6">
            Effective Date: December 2026
          </p>
        </div>

        <div className="border-t border-ink/10">
          {sections.map((section, idx) => (
            <Accordion key={section.title} title={section.title} defaultOpen={idx === 0}>
              {section.body}
            </Accordion>
          ))}
        </div>
      </div>
    </div>
  );
};

export default PrivacyPolicyPage;
