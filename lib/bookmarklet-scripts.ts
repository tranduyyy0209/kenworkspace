import { getSiteUrl } from "@/lib/site-url";

/** Bookmarklet source: open vocab save popup (define). */
export function buildVocabBookmarklet(baseUrl = getSiteUrl()): string {
    const base = baseUrl.replace(/\/$/, "");
    return `javascript:(function(){var sel=window.getSelection();var w=sel?sel.toString().trim():'';if(!w){alert('Select a word first');return;}var ctx='';try{var r=sel.getRangeAt(0);var c=r.commonAncestorContainer;var el=c.nodeType===3?c.parentElement:c;var bt=['P','DIV','LI','TD','BLOCKQUOTE','H1','H2','H3'];while(el&&bt.indexOf(el.tagName)<0)el=el.parentElement;ctx=el?(el.textContent||'').trim().slice(0,300):'';}catch(e){}var url='${base}/define-popup?word='+encodeURIComponent(w)+(ctx?'&context='+encodeURIComponent(ctx):'');window.open(url,'vocab_popup','width=420,height=520,resizable=yes,scrollbars=yes');})();`;
}

/** Bookmarklet source: open translate popup. */
export function buildTranslateBookmarklet(baseUrl = getSiteUrl()): string {
    const base = baseUrl.replace(/\/$/, "");
    return `javascript:(function(){var sel=window.getSelection();var w=sel?sel.toString().trim():'';if(!w){alert('Select a word first');return;}var ctx='';try{var r=sel.getRangeAt(0);var c=r.commonAncestorContainer;var el=c.nodeType===3?c.parentElement:c;var bt=['P','DIV','LI','TD','BLOCKQUOTE','H1','H2','H3'];while(el&&bt.indexOf(el.tagName)<0)el=el.parentElement;ctx=el?(el.textContent||'').trim().slice(0,300):'';}catch(e){}var url='${base}/define-popup?mode=translate&word='+encodeURIComponent(w)+(ctx?'&context='+encodeURIComponent(ctx):'');window.open(url,'translate_popup','width=400,height=480,resizable=yes,scrollbars=yes');})();`;
}
