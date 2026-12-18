import { parseDocument } from 'htmlparser2';
import { selectAll } from 'css-select';
import * as domutils from 'domutils';
import render from 'dom-serializer';

function wrapNodes(nodes, xmlMode) {
  const list = Array.isArray(nodes) ? nodes.filter(Boolean) : nodes ? [nodes] : [];

  const api = {
    get length() {
      return list.length;
    },
    toArray() {
      return [...list];
    },
    get(index) {
      if (index === undefined) return [...list];
      return index < 0 ? list[list.length + index] : list[index];
    },
    first() {
      return wrapNodes(list.slice(0, 1), xmlMode);
    },
    slice(start, end) {
      return wrapNodes(list.slice(start, end), xmlMode);
    },
    each(fn) {
      list.forEach((el, i) => fn.call(el, i, el));
      return api;
    },
    map(fn) {
      const mapped = [];
      for (let i = 0; i < list.length; i += 1) {
        const res = fn.call(list[i], i, list[i]);
        if (res !== undefined && res !== null) {
          if (Array.isArray(res)) mapped.push(...res);
          else mapped.push(res);
        }
      }
      return wrapNodes(mapped, xmlMode);
    },
    find(selector) {
      const found = [];
      for (const el of list) {
        const children = el.children || [];
        found.push(...selectAll(selector, children, { xmlMode }));
      }
      return wrapNodes(found, xmlMode);
    },
    attr(name, value) {
      if (value === undefined) {
        const el = list[0];
        return el?.attribs ? el.attribs[name] : undefined;
      }
      for (const el of list) {
        if (!el.attribs) el.attribs = {};
        el.attribs[name] = String(value);
      }
      return api;
    },
    text() {
      return list.map((el) => domutils.textContent(el)).join('');
    },
    remove() {
      for (const el of list) {
        domutils.removeElement(el);
      }
      return api;
    },
    append(content) {
      const text = typeof content === 'string' ? content : String(content ?? '');
      for (const el of list) {
        if (!el.children) el.children = [];
        const textNode = {
          type: 'text',
          data: text,
          parent: el,
          prev: el.children.at(-1) || null,
          next: null,
        };
        if (el.children.length > 0) {
          el.children[el.children.length - 1].next = textNode;
        }
        el.children.push(textNode);
      }
      return api;
    },
  };

  return api;
}

export function load(input, options = {}) {
  const xmlMode = Boolean(options?.xml || options?.xmlMode);
  const doc =
    typeof input === 'string'
      ? parseDocument(input, { xmlMode })
      : { type: 'root', children: Array.isArray(input) ? input : input ? [input] : [] };

  function $(selector) {
    if (!selector) return wrapNodes([], xmlMode);
    if (typeof selector === 'string') {
      return wrapNodes(selectAll(selector, doc, { xmlMode }), xmlMode);
    }
    return wrapNodes(selector, xmlMode);
  }

  $.html = (node) => render(node ?? doc, { xmlMode, decodeEntities: false });
  $.text = () => domutils.textContent(doc);
  $.root = () => wrapNodes([doc], xmlMode);

  return $;
}

export default { load };
