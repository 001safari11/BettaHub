import { Link } from 'react-router-dom';
import Jar from './art/Jar.jsx';
import LotTag from './LotTag.jsx';

/** A jar standing on the shelf with its tag hanging below. Used in every product grid. */
export default function ProductLot({ product, headingLevel = 3, showcase = false }) {
  return (
    <article className="group flex flex-col">
      <Link to={`/shop/${product.slug}`} tabIndex={-1} aria-hidden="true" className="relative mx-auto block w-full max-w-[13rem] px-4 sm:max-w-none sm:px-6">
        <Jar product={product} lit={false} className="transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:-translate-y-1" />
        <span className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100" style={{ background: 'radial-gradient(closest-side, rgb(221 231 234 / 0.1), transparent)' }} />
      </Link>
      <div className="relative z-10 -mt-3"><LotTag product={product} headingLevel={headingLevel} showcase={showcase} /></div>
    </article>
  );
}
