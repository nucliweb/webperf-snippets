import path from "node:path";
import Link from "next/link";
import { demoCatalog } from "../lib/catalog";
import { Title } from "./Catalog";

// Every demo the pages embed, read from content/ at build time (lib/catalog.js)
export function DemoList() {
  return (
    <ul className="wp-catalog">
      {demoCatalog(path.join(process.cwd(), "content")).map((demo) => (
        <li key={demo.src}>
          <Link href={demo.url} className="wp-catalog-title">
            <Title text={demo.title} />
          </Link>
          <p>{demo.description}</p>
          <p>
            <a href={demo.src} target="_blank" rel="noopener noreferrer" className="wp-catalog-title">
              Open demo ↗
            </a>
            {" · "}
            <Link href={demo.url} className="wp-catalog-title">
              Read the page
            </Link>
          </p>
        </li>
      ))}
    </ul>
  );
}
