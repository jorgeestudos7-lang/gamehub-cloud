"use client";
import { useEffect, useState } from "react";
import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";
type Props = { amountCents: number; email: string; onSubmit: (formData: Record<string, unknown>) => Promise<void> };
export default function MercadoPagoCardCheckout({ amountCents, email, onSubmit }: Props) {
  const [publicKey, setPublicKey] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/payments/config", { cache: "no-store" }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar o checkout.");
      if (active) { setPublicKey(data.publicKey); initMercadoPago(data.publicKey, { locale: "pt-BR" }); }
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Checkout indisponível."); });
    return () => { active = false; };
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (!publicKey) return <p>Carregando checkout seguro do Mercado Pago...</p>;
  return <div className="mp-card-checkout">
    <p>Pagamento protegido pelo Mercado Pago. Os dados sensíveis do cartão são tokenizados no navegador e não passam pelo servidor Sky Hub.</p>
    <CardPayment initialization={{ amount: amountCents / 100, payer: { email } }}
      onSubmit={async formData => {
        setError("");
        try { await onSubmit(formData as unknown as Record<string, unknown>); }
        catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível processar o cartão."); throw reason; }
      }}
      onError={reason => setError(reason instanceof Error ? reason.message : "O formulário do cartão apresentou um erro.")}
    />
    {error && <p role="alert">{error}</p>}
  </div>;
}