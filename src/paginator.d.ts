declare module "lesy:paginator" {
  export class Paginator extends HTMLElement {
    page: number;
    pages: number;
    size: number;
    open(book: { dir: string; sections: { load: () => string }[] }): void;
    goTo(target: {
      index: number;
      anchor: (doc: Document) => HTMLElement | number;
    }): Promise<void>;
    prev(): Promise<void>;
    next(): Promise<void>;
    destroy(): void;
  }
}
