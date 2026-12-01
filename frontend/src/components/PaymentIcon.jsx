/** A choice's logo on a white badge (the logos are made for light backgrounds), or its icon. */
export default function PaymentIcon({ icon: Icon, className = 'h-6 w-10' }) {
  if (typeof Icon === 'string') {
    return <span className={`inline-flex shrink-0 items-center justify-center rounded bg-white p-0.5 ${className}`}><img src={Icon} alt="" className="max-h-full max-w-full object-contain" /></span>;
  }
  return <span className={`inline-flex shrink-0 items-center justify-center ${className}`}><Icon className="size-5" aria-hidden="true" /></span>;
}
