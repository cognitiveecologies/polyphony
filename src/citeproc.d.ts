declare module 'citeproc' {
  const CSL: { Engine: new (sys: unknown, style: string, lang?: string, forceLang?: boolean) => any };
  export default CSL;
}
