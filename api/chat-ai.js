import { PUBLIC_PAGE_KNOWLEDGE } from './site-knowledge.js';

export const config = { maxDuration: 60 };

const SUPABASE_TIMEOUT_MS = 5000;
const AI_TIMEOUT_MS = 4500;

async function fetchWithTimeout(url, options = {}, timeoutMs = SUPABASE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonObject(text) {
  const source = String(text || '').trim();
  const candidates = [
    source,
    source.replace(/^\uFEFF/, '').replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}\s*$/, '').trim(),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }

  // Some model responses include a short preamble or Markdown around the JSON.
  // Extract the first complete JSON object without breaking on braces inside strings.
  for (const candidate of candidates) {
    const start = candidate.indexOf('{');
    if (start < 0) continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < candidate.length; i += 1) {
      const ch = candidate[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            const parsed = JSON.parse(candidate.slice(start, i + 1));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
          } catch {}
          break;
        }
      }
    }
  }
  throw new Error('Model response did not contain a valid JSON object');
}

function jsonError(res, status, message) {
  return res.status(status).json({ error: message });
}

function buildFallbackResponse(question, productContext, settings, history = []) {
  const q = String(question || '').toLowerCase();
  const has = (...words) => words.some((word) => q.includes(word));
  const replies = [];
  const add = (...parts) => parts.filter(Boolean).forEach((part) => replies.push(String(part).slice(0, 600)));
  const money = (value) => value === null || value === undefined || value === '' ? null : '৳' + value;
  const romanHairFall = /\b(?:cul|chul)\b.*\b(?:pore|porche|jhore|jhorche)\b|\b(?:hair\s*fall|hairfall|hair\s*loss)\b/i.test(q);
  const hairFallConcern = romanHairFall || has('চুল পড়ে', 'চুল পড়ে', 'চুল ঝরে', 'চুল ঝরছে', 'অনেক চুল', 'চুল পড়া', 'চুল পড়া', 'hair fall', 'hairfall', 'hair loss');
  const conversationText = [question, ...(Array.isArray(history) ? history.slice(-14).map((item) => item && item.message || '') : [])].join(' ').toLowerCase();
  const matchedProduct = (Array.isArray(productContext) ? productContext : []).find((product) => {
    const names = [product.name_bn, product.name_en, product.slug].filter(Boolean).map((value) => String(value).toLowerCase());
    return names.some((name) => conversationText.includes(name)) ||
      (/hair\s*pack|hairpack|হেয়ার প্যাক|হেয়ার প্যাক|হেয়ারপ্যাক|হেয়ারপ্যাক/.test(conversationText) && /hair|চুল|হেয়ার|হেয়ার/.test([product.name_bn, product.name_en, product.slug].join(' ').toLowerCase()));
  }) || ((Array.isArray(productContext) ? productContext.length : 0) === 1 ? productContext[0] : null);
  const priceIntent = !(/\b(?:offer|discount|delivery|courier|shipping|charge)\b/i.test(q) || /অফার|ডিসকাউন্ট|ডেলিভারি|কুরিয়ার|কুরিয়ার|চার্জ|ছাড়|ছাড়/.test(q)) && (/\b(?:price|dam|daam|koto|how much|cost)\b/i.test(q) || has('দাম', 'মূল্য', 'কত টাকা', 'কত দাম', 'দাম কত'));
  const stockIntent = !(/\b(?:offer|discount)\b/i.test(q) || /অফার|ডিসকাউন্ট|ছাড়|ছাড়/.test(q)) && (/\b(?:stock|available|availability|pabo)\b/i.test(q) || has('স্টক', 'পাওয়া যাবে', 'পাওয়া যাবে', 'আছে কি', 'আছে নাকি'));
  const usageIntent = /\b(?:how to use|use korbo|kivabe use|kibhabe use|use korar niyom)\b/i.test(q) || has('ব্যবহার', 'কিভাবে লাগাব', 'কীভাবে লাগাব', 'ব্যবহারের নিয়ম', 'ব্যবহারের নিয়ম');
  const ingredientIntent = /\b(?:ingredient|upadan|ki diye|ki ki diye)\b/i.test(q) || has('উপাদান', 'কি দিয়ে তৈরি', 'কী দিয়ে তৈরি', 'কী কী উপাদান');
  const benefitIntent = /\b(?:benefit|upokar|kaj kore|ki kaj)\b/i.test(q) || has('উপকার', 'কী কাজে লাগে', 'কি কাজে লাগে', 'কাজ কী');
  const orderIntent = /\b(?:order|ordar|nibo|niben|kinbo|buy)\b/i.test(q) || has('অর্ডার', 'কিনব', 'নেব', 'নিতে চাই');
  const quantityMatch = q.match(/(?:^|\D)(\d{1,2})(?!\d)\s*(?:pcs?|piece|ta|টি|পিস)?\b/) || String(question || '').match(/([০-৯]{1,2})\s*(?:টি|পিস)?/);
  const quantity = quantityMatch ? Number(String(quantityMatch[1]).replace(/[০-৯]/g, (digit) => '০১২৩৪৫৬৭৮৯'.indexOf(digit))) : null;
  const bargainIntent = orderIntent && (
    /(?:\b(?:taka|tk)\s*(?:hole|if)|টাকা\s*হলে)/i.test(q) ||
    /(?:^|\D)\d{2,5}\s*(?:taka|tk|টাকা)(?![a-z])/i.test(q) ||
    /(?:কম দামে|কমে হলে|দাম কম|কম টাকা|discount|ডিসকাউন্ট)/i.test(q)
  );
  const resultGuaranteeIntent = /(?:\\b(?:kaj|kaaj)\\s+na\\s+korle\\b|\\b(?:result|folafol)\\s+na\\s+(?:pele|hole)\\b|\\b(?:money\\s*back|guarantee|refund)\\b)/i.test(q) || has('কাজ না করলে', 'কাজ না হলে', 'কাজ না করলে কি', 'ফলাফল না পেলে', 'ফল না পেলে', 'রেজাল্ট না পেলে', 'টাকা ফেরত', 'টাকা ফেরত পাব', 'টাকা ফেরত দিবেন', 'রিফান্ড পাব');
  if (resultGuaranteeIntent) {
    add('আমাদের Return & Refund Policy অনুযায়ী, শুধু প্রত্যাশিত ফলাফল না পাওয়ার কারণে পণ্য ফেরত বা টাকা রিফান্ড প্রযোজ্য নয়। কারণ ব্যক্তিভেদে ফলাফল ভিন্ন হতে পারে।');
    add('তবে ডেলিভারির সময় পণ্য ক্ষতিগ্রস্ত হলে, ভুল পণ্য পাঠানো হলে, অথবা গ্রহণের ৩ মাসের মধ্যে পণ্যের মেয়াদ শেষ হলে Policy অনুযায়ী প্রমাণ সাপেক্ষে রিটার্ন বা রিফান্ডের ব্যবস্থা রয়েছে।');
    add('সম্পূর্ণ নিয়ম: https://homemade-beauty-care.vercel.app/returns-refunds');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  if (bargainIntent && matchedProduct && quantity && quantity <= 100) {
    const offered = q.match(/(?:^|\D)(\d{2,5})(?!\d)\s*(?:taka|tk|টাকা)/i);
    const offeredPrice = offered ? Number(offered[1]) : null;
    add('দুঃখিত, আমাদের পণ্যের মূল্য ওয়েবসাইটে নির্ধারিত—তাই আপনার প্রস্তাবিত কম দামে দেওয়া সম্ভব নয়।');
    add((matchedProduct.name_bn || matchedProduct.name_en) + '-এর বর্তমান ও চূড়ান্ত মূল্য ৳' + matchedProduct.price + '।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  if (orderIntent) {
    if (!matchedProduct) {
      add('অবশ্যই, অর্ডার করতে সাহায্য করছি।', 'আপনি কোন পণ্যটি নিতে চান?');
      return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
    }
    if (!quantity || quantity < 1 || quantity > 100) {
      add('জি, ' + (matchedProduct.name_bn || matchedProduct.name_en) + ' অর্ডার করতে পারবেন।', 'কয়টি নিতে চান?');
      return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
    }
    if (Number(matchedProduct.stock || 0) < quantity) {
      add('দুঃখিত, এই মুহূর্তে প্রয়োজনীয় পরিমাণ স্টক নেই।', 'অ্যাডমিন স্টক নিশ্চিত করে আপনাকে জানাবেন।');
      return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true };
    }
    add('জি, আপনার ' + (matchedProduct.name_bn || matchedProduct.name_en) + ' অর্ডারের তথ্য নিচ্ছি।', 'নাম, মোবাইল নম্বর ও ঠিকানা দেওয়ার ফর্মটি খুলে দিচ্ছি।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: true, productName: matchedProduct.name_bn || matchedProduct.name_en, quantity, unitPrice: Number(matchedProduct.price), handoff: false };
  }
  if (matchedProduct && priceIntent) {
    const currentPrice = money(matchedProduct.price);
    const oldPrice = Number(matchedProduct.old_price || 0);
    add((matchedProduct.name_bn || matchedProduct.name_en) + ' এর বর্তমান মূল্য ' + currentPrice + '।');
    if (oldPrice > Number(matchedProduct.price || 0)) add('আগের মূল্য ' + money(oldPrice) + '—এখন সাশ্রয় হচ্ছে ' + money(oldPrice - Number(matchedProduct.price)) + '।');
    add('আপনি চাইলে কয়টি নিতে চান জানাতে পারেন, অর্ডার করতে সাহায্য করব।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  if (matchedProduct && stockIntent) {
    const available = Number(matchedProduct.stock || 0);
    add(available > 0 ? 'জি, ' + (matchedProduct.name_bn || matchedProduct.name_en) + ' বর্তমানে স্টকে আছে।' : 'দুঃখিত, এই পণ্যটি বর্তমানে স্টকে নেই।');
    if (available > 0) add('বর্তমান মূল্য ' + money(matchedProduct.price) + '।', 'চাইলে অর্ডার করতে সাহায্য করতে পারি।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  if (matchedProduct && usageIntent && matchedProduct.how_to_use) {
    const steps = String(matchedProduct.how_to_use).split(/\n+/).map((part) => part.replace(/^[\s✅•-]+/, '').trim()).filter(Boolean);
    add((matchedProduct.name_bn || matchedProduct.name_en) + ' ব্যবহারের নিয়ম:', steps.slice(0, 2).join(' '), steps.slice(2, 4).join(' '), 'আর কোনো বিষয়ে জানতে চাইলে বলুন।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  if (matchedProduct && ingredientIntent && matchedProduct.ingredients) {
    add((matchedProduct.name_bn || matchedProduct.name_en) + ' তৈরি হয় এই উপাদানগুলো দিয়ে:', String(matchedProduct.ingredients).slice(0, 900));
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  if (matchedProduct && benefitIntent && matchedProduct.benefits) {
    add(String(matchedProduct.benefits).slice(0, 900), 'ফলাফল ব্যক্তি ও চুলের অবস্থাভেদে ভিন্ন হতে পারে।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  const offerIntent = /\b(?:offer|offers|discount|sale|promo|promotion|deal)\b/i.test(q) || has('অফার', 'ছাড়', 'ছাড়', 'ডিসকাউন্ট', 'কম্বো', 'kono offer', 'kon offer', 'offer ache', 'offer ase', 'offer ase naki', 'kono discount');
  if (offerIntent) {
    if (settings.settings_available !== true) {
      add('অফারের বর্তমান তথ্য ডেটাবেস থেকে যাচাই করা যাচ্ছে না।', 'ভুল তথ্য না দিয়ে অ্যাডমিনের কাছে নিশ্চিত করার অনুরোধ পাঠাচ্ছি।');
      return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true };
    }
    const offerParts = [];
    if (settings.combo_offer_enabled === true && settings.combo_offer_title && settings.combo_offer_price !== null && settings.combo_offer_price !== undefined && settings.combo_offer_price !== '') {
      offerParts.push(String(settings.combo_offer_title));
      if (settings.combo_offer_description) offerParts.push(String(settings.combo_offer_description));
      if (settings.combo_offer_original_price) offerParts.push('আগের মূল্য ৳' + settings.combo_offer_original_price + '।');
      offerParts.push('অফার মূল্য ৳' + settings.combo_offer_price + '।');
      if (settings.combo_offer_button_link) offerParts.push('বিস্তারিত: ' + settings.combo_offer_button_link);
      add('জি, বর্তমানে আমাদের একটি Combo Offer চালু আছে।', offerParts.join(' '), 'আপনি চাইলে Combo Offer-টি অর্ডার করতে সাহায্য করতে পারি।');
    } else {
      const saleProducts = (Array.isArray(productContext) ? productContext : [])
        .filter((product) => product.on_sale === true && Number(product.stock || 0) > 0 && Number(product.old_price || 0) > Number(product.price || 0))
        .slice(0, 3);
      if (saleProducts.length) {
        add('জি, বর্তমানে কিছু পণ্যে অফার চলছে:', saleProducts.map((p) => (p.name_bn || p.name_en) + ' — ৳' + p.price + ' (আগের মূল্য ৳' + p.old_price + ')').join('। '), 'কোন পণ্যটির অফার সম্পর্কে জানতে চান?');
      } else {
        add('এই মুহূর্তে ডেটাবেসে কোনো সক্রিয় অফারের তথ্য পাওয়া যায়নি।', 'নতুন অফার চালু হলে ওয়েবসাইটে আপডেট করা হবে; চাইলে নির্দিষ্ট পণ্যের দাম জানাতে পারি।');
      }
    }
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  const isGreeting = has('হ্যালো', 'হ্যালো', 'hello', 'hi', 'আসসালামু', 'assalamu', 'নমস্কার');
  if (isGreeting) {
    add('আসসালামু আলাইকুম! Homemade Beauty Care-এ আপনাকে স্বাগতম।', 'চুলের যত্ন নাকি ত্বকের যত্নের পণ্য খুঁজছেন?');
    return { reply: replies.join(' '), replies, orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  const romanDeliveryIntent = /\b(?:delivery|courier)\b.*\b(?:charge|koto|cost|fee)\b|\b(?:dhaka|inside|outside)\b.*\b(?:delivery|charge)\b/i.test(q) || /\b(?:delivery|courier)\s*(?:koto|charge|fee)\b/i.test(q);
  if (romanDeliveryIntent || has('ডেলিভারি চার্জ', 'delivery charge', 'ডেলিভারি কত', 'কুরিয়ার চার্জ', 'ঢাকার ভিতর', 'ঢাকার বাইরে', 'ডেলিভারি কত টাকা', 'ডেলিভারি খরচ')) {
    const inside = settings.delivery_inside_dhaka;
    const outside = settings.delivery_outside_dhaka;
    if (settings.settings_available !== true) { add('ডেলিভারি চার্জের বর্তমান তথ্য যাচাই করা যাচ্ছে না।', 'ভুল তথ্য না দিয়ে অ্যাডমিনের কাছে নিশ্চিত করার অনুরোধ পাঠাচ্ছি।'); return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true }; }
    add('ডেলিভারি চার্জের তথ্য:', inside !== null && inside !== undefined ? 'ঢাকার ভিতরে ' + money(inside) + '.' : 'ঢাকার ভিতরের চার্জটি এখন নিশ্চিত করতে পারছি না.', outside !== null && outside !== undefined ? 'ঢাকার বাইরে ' + money(outside) + '.' : 'ঢাকার বাইরের চার্জটি এখন নিশ্চিত করতে পারছি না.');
    add('আপনার ডেলিভারি এলাকা জানালে টিম সঠিক চার্জ নিশ্চিত করতে পারবে।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: inside === null || inside === undefined || outside === null || outside === undefined };
  }
  if (/\b(?:cash on delivery|cod|cash delivery|product pawar por payment)\b/i.test(q) || has('ক্যাশ অন ডেলিভারি', 'হাতে পেয়ে', 'পণ্য পেয়ে টাকা', 'পণ্য হাতে পেয়ে টাকা')) {
    if (settings.settings_available !== true) { add('ক্যাশ অন ডেলিভারি চালু আছে কি না, এখন যাচাই করতে পারছি না।', 'অ্যাডমিনের কাছে নিশ্চিত করার অনুরোধ পাঠাচ্ছি।'); return { reply: replies.join(' '), replies, orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true }; }
    add(settings.cash_on_delivery_enabled === true ? 'জি, ওয়েবসাইটের সেটিংস অনুযায়ী ক্যাশ অন ডেলিভারি চালু আছে।' : 'দুঃখিত, বর্তমানে ক্যাশ অন ডেলিভারি চালু নেই।', 'আপনি চাইলে পছন্দের পণ্যটি জানাতে পারেন।');
    return { reply: replies.join(' '), replies, orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  const contactIntent = /\b(?:phone|contact|whatsapp|number|email|address|location)\b/i.test(q) || has('ফোন নম্বর', 'মোবাইল নম্বর', 'যোগাযোগ', 'হোয়াটসঅ্যাপ', 'হোয়াটসঅ্যাপ', 'ঠিকানা', 'ইমেইল');
  if (contactIntent) {
    if (settings.settings_available !== true) { add('যোগাযোগের তথ্য এখন যাচাই করা যাচ্ছে না।', 'অ্যাডমিনের কাছে নিশ্চিত করার অনুরোধ পাঠাচ্ছি।'); return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true }; }
    const contacts = [];
    if (settings.contact_phone) contacts.push('ফোন: ' + settings.contact_phone);
    if (settings.whatsapp_number) contacts.push('WhatsApp: ' + settings.whatsapp_number);
    if (settings.contact_email) contacts.push('ইমেইল: ' + settings.contact_email);
    if (settings.business_address) contacts.push('ঠিকানা: ' + settings.business_address);
    if (contacts.length) { add('আমাদের যোগাযোগের তথ্য:', contacts.join('। ')); return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false }; }
    add('যোগাযোগের তথ্য এখন পাওয়া যাচ্ছে না।', 'অ্যাডমিনের কাছে নিশ্চিত করার অনুরোধ পাঠাচ্ছি।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true };
  }
  const freeDeliveryIntent = /\b(?:free delivery|free shipping|delivery free)\b/i.test(q) || has('ফ্রি ডেলিভারি', 'ডেলিভারি ফ্রি', 'ফ্রি চার্জ', 'ফ্রি কুরিয়ার');
  if (freeDeliveryIntent) {
    if (settings.settings_available !== true) { add('ফ্রি ডেলিভারির বর্তমান শর্ত যাচাই করা যাচ্ছে না।', 'অ্যাডমিনের কাছে নিশ্চিত করার অনুরোধ পাঠাচ্ছি।'); return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true }; }
    if (settings.free_delivery_enabled === true) {
      const threshold = settings.free_delivery_threshold || settings.free_delivery_minimum;
      add('জি, ফ্রি ডেলিভারি সুবিধা চালু আছে।', threshold ? 'ন্যূনতম অর্ডার ৳' + threshold + ' হলে এই সুবিধা পাওয়া যাবে।' : 'অর্ডারের শর্তটি অ্যাডমিনের কাছে নিশ্চিত করে নিতে হবে।');
      return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: !threshold };
    }
    add('দুঃখিত, বর্তমানে ফ্রি ডেলিভারি চালু নেই।', 'ডেলিভারি চার্জ ঢাকার ভিতরে ও বাইরে আলাদা।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  const onlinePaymentIntent = /\b(?:online payment|bkash|bKash|nagad|rocket|card payment)\b/i.test(q) || has('অনলাইন পেমেন্ট', 'বিকাশ', 'নগদ', 'রকেট', 'কার্ডে পেমেন্ট');
  if (onlinePaymentIntent) {
    if (settings.settings_available !== true) { add('পেমেন্টের বর্তমান ব্যবস্থা যাচাই করা যাচ্ছে না।', 'অ্যাডমিনের কাছে নিশ্চিত করার অনুরোধ পাঠাচ্ছি।'); return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true }; }
    if (settings.online_payment_enabled === true) add('জি, ওয়েবসাইটে অনলাইন পেমেন্ট সুবিধা চালু আছে।', 'নির্দিষ্ট পেমেন্ট মাধ্যমটি অর্ডারের সময় যাচাই করে নেবেন।');
    else add('বর্তমানে অনলাইন পেমেন্ট চালু নেই।', settings.cash_on_delivery_enabled === true ? 'ক্যাশ অন ডেলিভারি সুবিধা চালু আছে।' : 'পেমেন্টের বিকল্পটি অ্যাডমিনের কাছে নিশ্চিত করে নিতে হবে।');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  if (hairFallConcern) {
    const hairProducts = (Array.isArray(productContext) ? productContext : [])
      .filter((product) => Number(product.stock || 0) > 0)
      .map((product) => {
        const searchable = [product.name_bn, product.name_en, product.description, product.benefits, product.ingredients, product.how_to_use, product.suitable_for, product.slug].filter(Boolean).join(' ').toLowerCase();
        const relevant = /hair|চুল|হেয়ার|হেয়ার|hair-care|hair-oil|hair-pack/.test(searchable);
        const supportsConcern = /fall|loss|ঝরা|পড়া|পড়া|মজবুত|গোড়া|গোড়া|scalp|স্ক্যাল্প/.test(searchable);
        return { product, score: relevant ? (supportsConcern ? 3 : 1) : 0 };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    if (hairProducts.length) {
      const suggestions = hairProducts.map(({ product }) => {
        const name = product.name_bn || product.name_en || 'পণ্য';
        const price = money(product.price);
        return name + (price ? ' — ' + price : '') + (product.link ? '। বিস্তারিত: ' + product.link : '');
      });
      add('বুঝতে পারছি, আপনার অনেক চুল পড়ছে—এটা নিশ্চয়ই চিন্তার বিষয়।', 'ক্যাটালগে চুলের যত্নের যে পণ্যগুলো আছে, সেগুলো দেখতে পারেন: ' + suggestions.join(' | '), 'চুল পড়া কতদিন ধরে হচ্ছে—সম্প্রতি, নাকি অনেক দিন ধরে?');
      return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
    }
    add('বুঝতে পারছি, আপনার অনেক চুল পড়ছে—এটা নিশ্চয়ই চিন্তার বিষয়।', 'চুল পড়ার কারণ শুধু চ্যাটে নিশ্চিত করা সম্ভব নয়; প্রয়োজনে চর্মরোগ বিশেষজ্ঞের পরামর্শ নিন।', 'চুল পড়া কতদিন ধরে হচ্ছে—সম্প্রতি, নাকি অনেক দিন ধরে?');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  const queryWords = q.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);
  const scored = (Array.isArray(productContext) ? productContext : []).map((product) => {
    const haystack = [product.name_bn, product.name_en, product.description, product.benefits, product.ingredients, product.suitable_for, product.how_to_use, product.slug].filter(Boolean).join(' ').toLowerCase();
    let score = queryWords.reduce((sum, word) => sum + (haystack.includes(word) ? 2 : 0), 0);
    if (has('চুল', 'hair', 'হেয়ার', 'হেয়ার') && /hair|চুল|হেয়ার|হেয়ার/.test(haystack)) score += 2;
    if (has('ত্বক', 'skin', 'face', 'মুখ', 'স্কিন', 'ফেস') && /skin|face|ত্বক|মুখ|স্কিন|ফেস/.test(haystack)) score += 2;
    return { product, score };
  }).filter((item) => item.score > 0 && Number(item.product.stock || 0) > 0).sort((a, b) => b.score - a.score).slice(0, 2);
  if (scored.length) {
    const items = scored.map(({ product }) => {
      const name = product.name_bn || product.name_en || 'পণ্য';
      const price = money(product.price);
      return name + (price ? ' — ' + price : '') + (product.link ? '। বিস্তারিত: ' + product.link : '');
    });
    add('আপনার প্রশ্ন অনুযায়ী ক্যাটালগে এই পণ্যগুলো মিলেছে:', items.join(' | '), 'কোন পণ্যটি সম্পর্কে বিস্তারিত জানতে চান?');
    return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false };
  }
  const originalQuestion = String(question || '').trim().slice(0, 220);
  if (originalQuestion) add('আপনার প্রশ্নটি পেয়েছি: “' + originalQuestion + '”।');
  add('এই মুহূর্তে ক্যাটালগ বা সেটিংস থেকে নির্ভরযোগ্য উত্তর নিশ্চিত করা যাচ্ছে না।', 'ভুল তথ্য না দিয়ে আপনার মেসেজটি টিমের নজরে রাখছি; চ্যাটটি খোলা রাখুন, অ্যাডমিন উত্তর দেবেন।');
  return { reply: replies.join(' '), replies: replies.slice(0, 3), orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true };
}


export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return jsonError(res, 405, 'Method not allowed');
  }

  const geminiApiKey = process.env.GEMINI_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!geminiApiKey) return jsonError(res, 503, 'Vercel-এ GEMINI_API_KEY সেট করা নেই। Google AI Studio থেকে API key যোগ করুন।');
  if (!supabaseUrl || !supabaseAnonKey) return jsonError(res, 503, 'Supabase server configuration পাওয়া যায়নি।');

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
  const visitorToken = typeof body.visitorToken === 'string' ? body.visitorToken : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)) {
    return jsonError(res, 400, 'Chat conversation ID সঠিক নয়।');
  }
  if (visitorToken.length < 20 || visitorToken.length > 200) return jsonError(res, 400, 'Visitor token সঠিক নয়।');

  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  const headers = {
    apikey: supabaseAnonKey,
    Authorization: 'Bearer ' + supabaseAnonKey,
    'Content-Type': 'application/json',
  };

  let stage = 'chat history';
  try {
    console.info('AI chat request started');
    const historyResponse = await fetchWithTimeout(baseUrl + '/rest/v1/rpc/get_guest_chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_visitor_token: visitorToken, p_conversation_id: conversationId }),
    }, SUPABASE_TIMEOUT_MS);
    if (!historyResponse.ok) return jsonError(res, 403, 'এই chat যাচাই করা যায়নি। Chat refresh করে আবার চেষ্টা করুন।');
    const history = await historyResponse.json();
    if (!Array.isArray(history) || history.length === 0) return jsonError(res, 400, 'এই chat-এ এখনো কোনো message পাওয়া যায়নি।');
    const latestMessage = history[history.length - 1];
    // Answer return/refund questions from the published Returns & Refunds policy.
    const latestQuestion = String(latestMessage.message || '').toLowerCase();
    const productNotWorkingComplaint = /\\b(?:hair\\s*pack|hairpack|pack)\\b.{0,45}\\b(?:kaj|kaaj)\\s+(?:kore\\s+)?(?:ni|nai|na|koreni|hoyni|hoy\\s+nai)|\\b(?:kaj|kaaj)\\s+(?:kore\\s+)?(?:ni|nai|na|koreni|hoyni|hoy\\s+nai).{0,45}\\b(?:hair\\s*pack|hairpack|pack)\\b|\\b(?:kaj|kaaj)\\s+(?:hocche|hochche|hoy)\\s+na|কাজ\\s*(?:করেনি|করে\\s*নি|করে\\s*নাই|হয়নি|হয়নি|হচ্ছে\\s*না|করছে\\s*না)/i.test(latestQuestion);
    const refundIntent = productNotWorkingComplaint
      || /(?:refund|return|money\\s*back|tk\\s*ferot|taka\\s*ferot|taka\\s*back|tk\\s*back|refund\\s*pabo|return\\s*niben)/i.test(latestQuestion)
      || /রিফান্ড|রিটার্ন|টাকা ফেরত|টাকা ফেরত দেন|টাকা ফেরত পাব|পণ্য ফেরত|ফেরত পাব|কাজ না করলে|কাজ না করে|ফল না পেলে|ফলাফল না পেলে|কাজ না করলে টাকা|পছন্দ না হলে/.test(latestQuestion);
    if (productNotWorkingComplaint) {
      // Verify the order using the phone saved on this authenticated guest-chat conversation.
      // If the customer shared a phone number in chat, prefer the most recent one.
      const conversationResponse = await fetchWithTimeout(baseUrl + '/rest/v1/rpc/get_guest_chat_conversation', {
        method: 'POST',
        headers,
        body: JSON.stringify({ p_visitor_token: visitorToken, p_conversation_id: conversationId }),
      }, SUPABASE_TIMEOUT_MS);
      let conversation = null;
      if (conversationResponse.ok) {
        const conversationData = await conversationResponse.json();
        conversation = Array.isArray(conversationData) ? conversationData[0] : conversationData;
      }

      const toEnglishDigits = (value) => String(value || '').replace(/[০-৯]/g, (digit) => '০১২৩৪৫৬৭৮৯'.indexOf(digit));
      const normalizeMobile = (value) => {
        let digits = toEnglishDigits(value).replace(/[^0-9]/g, '');
        if (digits.startsWith('008801')) digits = '0' + digits.slice(5);
        else if (digits.startsWith('8801')) digits = '0' + digits.slice(3);
        else if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;
        return /^01[3-9][0-9]{8}$/.test(digits) ? digits : '';
      };
      let orderMobile = '';
      for (const message of [...history].reverse()) {
        if (message.sender_type !== 'customer' || typeof message.message !== 'string') continue;
        const candidates = toEnglishDigits(message.message).match(/(?:\\+?88)?0?1[3-9](?:[\\s-]?[0-9]){8}/g) || [];
        for (const candidate of candidates) {
          orderMobile = normalizeMobile(candidate);
          if (orderMobile) break;
        }
        if (orderMobile) break;
      }
      if (!orderMobile) orderMobile = normalizeMobile(conversation?.customer_mobile);

      if (!orderMobile) {
        const reply = 'আপনার Hair Pack অর্ডারটি আগে যাচাই করে নিতে চাই। অনুগ্রহ করে অর্ডার করার সময় যে মোবাইল নম্বরটি দিয়েছিলেন, সেটি লিখবেন?';
        return res.status(200).json({ reply, replies: [reply], orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false });
      }

      const orderLookupResponse = await fetchWithTimeout(baseUrl + '/rest/v1/rpc/lookup_guest_chat_orders', {
        method: 'POST',
        headers,
        body: JSON.stringify({ p_visitor_token: visitorToken, p_conversation_id: conversationId, p_mobile: orderMobile }),
      }, SUPABASE_TIMEOUT_MS);
      if (!orderLookupResponse.ok) {
        console.error('Guest chat order verification failed:', orderLookupResponse.status);
        const reply = 'আপনার অর্ডারটি এখনই যাচাই করা যাচ্ছে না। অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন অথবা অ্যাডমিনকে জানান।';
        return res.status(200).json({ reply, replies: [reply], orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: true });
      }
      const matchedOrders = await orderLookupResponse.json();
      if (!Array.isArray(matchedOrders) || matchedOrders.length === 0) {
        const reply = 'এই চ্যাটে পাওয়া মোবাইল নম্বর দিয়ে কোনো অর্ডার খুঁজে পাইনি। অর্ডার করার সময় অন্য নম্বর ব্যবহার করে থাকলে সেটি লিখে দিন, আমি আবার যাচাই করছি।';
        return res.status(200).json({ reply, replies: [reply], orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false });
      }

      const replies = [
        'আপনার দেওয়া মোবাইল নম্বর দিয়ে আমাদের অর্ডার রেকর্ডে অর্ডার পাওয়া গেছে। বিষয়টি জানানোর জন্য ধন্যবাদ, Hair Pack ব্যবহার করেও প্রত্যাশিত ফল না পাওয়ায় আমরা দুঃখিত।',
        'আমাদের Return & Refund Policy অনুযায়ী, শুধু প্রত্যাশিত ফলাফল না পাওয়ার কারণে পণ্য ফেরত বা টাকা রিফান্ড প্রযোজ্য নয়; ফলাফল ব্যক্তি ও চুলের অবস্থাভেদে ভিন্ন হতে পারে।',
        'তবুও আপনার সমস্যাটি বুঝে সাহায্য করতে চাই। কতদিন ব্যবহার করেছেন এবং কী সমস্যা হচ্ছে জানালে আমাদের টিম বিষয়টি দেখে পরামর্শ দিতে পারবে। বিস্তারিত Policy: https://homemade-beauty-care.vercel.app/returns-refunds'
      ];
      console.info('Hair Pack complaint matched and order phone verified');
      return res.status(200).json({ reply: replies.join(' '), replies, orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false });
    }

    if (refundIntent) {
      const replies = productNotWorkingComplaint ? [
        'আপনার Hair Pack ব্যবহার করেও প্রত্যাশিত ফল না পাওয়ায় আমরা দুঃখিত। আপনার অভিজ্ঞতাটা আমাদের জানানোর জন্য ধন্যবাদ।',
        'আমাদের Return & Refund Policy অনুযায়ী, শুধু প্রত্যাশিত ফলাফল না পাওয়ার কারণে পণ্য ফেরত বা টাকা রিফান্ড প্রযোজ্য নয়; ফলাফল ব্যক্তি ও চুলের অবস্থাভেদে ভিন্ন হতে পারে।',
        'তবুও আপনার সমস্যাটি বুঝে সাহায্য করতে চাই। কতদিন ব্যবহার করেছেন এবং কী সমস্যা হচ্ছে জানালে আমাদের টিম বিষয়টি দেখে পরামর্শ দিতে পারবে। বিস্তারিত Policy: https://homemade-beauty-care.vercel.app/returns-refunds'
      ] : [
        'শুধু প্রত্যাশিত ফলাফল না পেলে পণ্য ফেরত বা টাকা রিফান্ড প্রযোজ্য নয়।',
        'তবে ডেলিভারির সময় পণ্য ক্ষতিগ্রস্ত হলে বা ভুল পণ্য পেলে ফেরত দিতে পারবেন; ৩ মাসের মধ্যে মেয়াদ শেষ হলে প্রমাণ সাপেক্ষে পূর্ণ রিফান্ড দেওয়া হয়।',
        'বিস্তারিত নিয়ম দেখুন: https://homemade-beauty-care.vercel.app/returns-refunds — আপনার ক্ষেত্রে সমস্যা হলে অর্ডার নম্বরসহ অ্যাডমিনকে জানান।'
      ];
      console.info('Published Returns & Refunds policy matched');
      return res.status(200).json({ reply: replies.join(' '), replies, orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false });
    }
    if (latestMessage.sender_type !== 'customer' || latestMessage.message_type !== 'text') {
      return jsonError(res, 409, 'এই message-এর উত্তর ইতিমধ্যে দেওয়া হয়েছে অথবা এটি text message নয়।');
    }

    // Approved, static FAQ answers are served directly from the database before calling Gemini.
    // Product price, stock, offers and delivery are deliberately excluded from this reusable memory.
    stage = 'approved AI knowledge';
    const dynamicQuestion = /\b(?:price|dam|daam|koto|cost|stock|available|offer|discount|delivery|courier|charge|shipping|order)\b/i.test(String(latestMessage.message || '')) || /দাম|মূল্য|কত টাকা|স্টক|অফার|ডিসকাউন্ট|ডেলিভারি|চার্জ|অর্ডার/.test(String(latestMessage.message || ''));
    if (!dynamicQuestion) {
    try {
      const knowledgeResponse = await fetchWithTimeout(
        baseUrl + '/rest/v1/ai_reply_knowledge?select=id,title,question_patterns,replies,category&approved=eq.true&is_active=eq.true&limit=100',
        { headers },
        2500
      );
      if (knowledgeResponse.ok) {
        const knowledgeRows = await knowledgeResponse.json();
        const normalize = (value) => String(value || '').toLowerCase()
          .normalize('NFKC')
          .replace(/[?؟!,.،؛:;'"“”()\\[\\]{}]/g, ' ')
          .replace(/\bkoyta\b/g, 'koyti')
          .replace(/\bkoto\b/g, 'koyti')
          .replace(/\btotal\b/g, ' ')
          .replace(/\s+/g, ' ').trim();
        const normalizedQuestion = normalize(latestMessage.message);
        const matchedKnowledge = (Array.isArray(knowledgeRows) ? knowledgeRows : []).find((row) =>
          Array.isArray(row.question_patterns) && row.question_patterns.some((pattern) => {
            const normalizedPattern = normalize(pattern);
            return normalizedPattern && (normalizedQuestion === normalizedPattern || normalizedQuestion.includes(normalizedPattern));
          })
        );
        if (matchedKnowledge && Array.isArray(matchedKnowledge.replies) && matchedKnowledge.replies.length) {
          const savedReplies = matchedKnowledge.replies
            .filter((part) => typeof part === 'string' && part.trim())
            .slice(0, 3)
            .map((part) => part.trim().slice(0, 600));
          if (savedReplies.length) {
            await fetchWithTimeout(baseUrl + '/rest/v1/rpc/increment_ai_reply_knowledge_use', { method: 'POST', headers, body: JSON.stringify({ p_id: matchedKnowledge.id }) }, 1200).catch(() => null);
            console.info('Approved AI knowledge matched', { category: matchedKnowledge.category });
            return res.status(200).json({
              reply: savedReplies.join(' '), replies: savedReplies,
              orderReady: false, productName: null, quantity: null, unitPrice: null, handoff: false,
            });
          }
        }
      } else {
        console.warn('Approved AI knowledge lookup unavailable', { status: knowledgeResponse.status });
      }
    } catch (knowledgeError) {
      console.warn('Approved AI knowledge lookup failed; continuing with live Gemini flow', {
        message: String(knowledgeError && knowledgeError.message || knowledgeError).slice(0, 160),
      });
    }
    }

    stage = 'live catalog and business settings';
    const [productsResponse, settingsResponse, landingResponse] = await Promise.all([
      fetchWithTimeout(
        baseUrl + '/rest/v1/products?select=name_en,name_bn,slug,short_description_bn,description_bn,benefits_bn,how_to_use_bn,ingredients_bn,who_is_it_for_bn,storage_bn,price,old_price,stock,is_on_sale,image_url,size_bn&is_active=eq.true&order=created_at.desc&limit=100',
        { headers },
        SUPABASE_TIMEOUT_MS
      ).catch((error) => {
        console.warn('Product catalog request failed', { message: String(error && error.message || error).slice(0, 160) });
        return null;
      }),
      fetchWithTimeout(
        baseUrl + '/rest/v1/site_settings?select=brand_name,brand_tagline_bn,phone,whatsapp_number,email,address_bn,delivery_inside_dhaka,delivery_outside_dhaka,free_delivery_threshold,free_delivery_enabled,free_delivery_minimum,cod_enabled,online_payment_enabled,announcement_bn,combo_offer_enabled,combo_offer_title,combo_offer_description,combo_offer_original_price,combo_offer_price,combo_offer_image_url,combo_offer_button_text,combo_offer_button_link,currency&id=eq.1&limit=1',
        { headers },
        SUPABASE_TIMEOUT_MS
      ).catch((error) => {
        console.warn('Site settings request failed', { message: String(error && error.message || error).slice(0, 160) });
        return null;
      }),
      fetchWithTimeout(
        baseUrl + '/rest/v1/hairpack_landing_page_settings?select=*&id=eq.1&limit=1',
        { headers },
        2500
      ).catch((error) => {
        console.warn('Public landing page settings request failed', { message: String(error && error.message || error).slice(0, 160) });
        return null;
      }),
    ]);

    const [productRows, settingsRows, landingRows] = await Promise.all([
      productsResponse && productsResponse.ok ? productsResponse.json().catch(() => []) : Promise.resolve([]),
      settingsResponse && settingsResponse.ok ? settingsResponse.json().catch(() => []) : Promise.resolve([]),
      landingResponse && landingResponse.ok ? landingResponse.json().catch(() => []) : Promise.resolve([]),
    ]);
    const products = Array.isArray(productRows) ? productRows : [];
    const productsAvailable = Array.isArray(productRows) && Boolean(productsResponse && productsResponse.ok);
    if (!productsAvailable) console.warn('Product catalog unavailable', { status: productsResponse && productsResponse.status });

    const settingsAvailable = Array.isArray(settingsRows) && settingsRows.length > 0;
    const siteSettings = settingsAvailable ? settingsRows[0] : {};

    let landingPageContext = {};
    if (Array.isArray(landingRows) && landingRows[0]) {
      const row = landingRows[0];
      const allowedKeys = [
        'is_enabled','hero_eyebrow','hero_title','hero_description','primary_button_text','secondary_button_text',
        'show_benefits','show_how_to_use','show_editorial_reviews','show_faq','show_whatsapp','show_sticky_order_bar',
        'reviews_heading','reviews_description','benefits_heading','how_to_use_heading','show_trust_strip',
        'show_product_info','show_contact_section','show_order_section','benefits_description','how_to_use_description',
        'order_heading','order_description','contact_heading','contact_description','trust_one_title','trust_one_description',
        'trust_two_title','trust_two_description','trust_three_title','trust_three_description'
      ];
      landingPageContext = Object.fromEntries(allowedKeys.filter((key) => row[key] !== undefined).map((key) => [key, row[key]]));
    } else if (landingResponse && !landingResponse.ok) {
      console.warn('Public landing page settings unavailable', { status: landingResponse.status });
    }
    const publicPageContext = PUBLIC_PAGE_KNOWLEDGE.map((page) => ({ page: page.page, url: page.url, content: page.content }));
    const origin = 'https://homemade-beauty-care.vercel.app';

    const productContext = (Array.isArray(products) ? products : []).map((p) => ({
      name_bn: p.name_bn,
      name_en: p.name_en,
      slug: p.slug,
      price: p.price,
      old_price: p.old_price,
      stock: p.stock,
      on_sale: p.is_on_sale,
      size: p.size_bn,
      description: p.short_description_bn || p.description_bn,
      benefits: String(p.benefits_bn || '').split(/\r?\n/).filter((line) => !/(মাসে|ইঞ্চি|মিনিমাম|গ্যারান্টি|নিশ্চিত ফল)/i.test(line)).join('\n'),
      ingredients: p.ingredients_bn,
      how_to_use: p.how_to_use_bn,
      suitable_for: p.who_is_it_for_bn,
      storage: p.storage_bn,
      image: p.image_url,
      link: origin + '/product/' + p.slug,
    }));

    const messages = history.slice(-18).map((m) => {
      let text = typeof m.message === 'string' ? m.message : '';
      if (/নতুন অর্ডার রিকোয়েস্ট|মোবাইল:\s*|সম্পূর্ণ ঠিকানা:/i.test(text)) {
        text = '[Customer submitted an order request. Personal details hidden.]';
      }
      if (m.sender_type === 'customer') return { role: 'user', content: text.slice(0, 3000) };
      const isAI = String(m.sender_name || '').toLowerCase().includes('ai assistant');
      return {
        role: 'assistant',
        content: (isAI ? text : 'মানব অ্যাডমিনের পূর্বের উত্তর: ' + text).slice(0, 3000),
      };
    }).filter((m) => m.content.trim());

    const questionWords = String(latestMessage.message || '').toLowerCase().split(/[^\\p{L}\\p{N}]+/u).filter((word) => word.length > 2);
    const modelProductContext = productContext
      .map((product) => {
        const searchable = [product.name_bn, product.name_en, product.slug, product.description, product.benefits, product.ingredients, product.how_to_use, product.suitable_for].filter(Boolean).join(' ').toLowerCase();
        let score = questionWords.reduce((total, word) => total + (searchable.includes(word) ? 2 : 0), 0);
        const question = String(latestMessage.message || '').toLowerCase();
        if (/চুল|hair|হেয়ার|হেয়ার/.test(question) && /hair|চুল|হেয়ার|হেয়ার/.test(searchable)) score += 3;
        if (/ত্বক|skin|face|মুখ|স্কিন|ফেস/.test(question) && /skin|face|ত্বক|মুখ|স্কিন|ফেস/.test(searchable)) score += 3;
        return { product, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 30)
      .map(({ product }) => product);

    const publicBusinessContext = {
      brand_name: siteSettings.brand_name,
      tagline_bn: siteSettings.brand_tagline_bn,
      contact_phone: siteSettings.phone,
      whatsapp_number: siteSettings.whatsapp_number,
      contact_email: siteSettings.email,
      business_address: siteSettings.address_bn,
      delivery_inside_dhaka: siteSettings.delivery_inside_dhaka,
      delivery_outside_dhaka: siteSettings.delivery_outside_dhaka,
      free_delivery_enabled: siteSettings.free_delivery_enabled,
      free_delivery_threshold: siteSettings.free_delivery_threshold,
      free_delivery_minimum: siteSettings.free_delivery_minimum,
      cash_on_delivery_enabled: siteSettings.cod_enabled,
      online_payment_enabled: siteSettings.online_payment_enabled,
      announcement: siteSettings.announcement_bn,
      combo_offer_enabled: siteSettings.combo_offer_enabled,
      combo_offer_title: siteSettings.combo_offer_title,
      combo_offer_description: siteSettings.combo_offer_description,
      combo_offer_original_price: siteSettings.combo_offer_original_price,
      combo_offer_price: siteSettings.combo_offer_price,
      combo_offer_image_url: siteSettings.combo_offer_image_url,
      combo_offer_button_text: siteSettings.combo_offer_button_text,
      combo_offer_button_link: siteSettings.combo_offer_button_link,
      currency: siteSettings.currency,
      settings_available: settingsAvailable,
      products_available: productsAvailable,
    };

    // Serve known product, price, stock, delivery, offer and order questions without waiting for Gemini.
    // Unknown or nuanced questions continue to the AI flow below.
    const fastReply = buildFallbackResponse(latestMessage.message, productContext, publicBusinessContext, history);
    if (fastReply && fastReply.handoff !== true) {
      console.info('Fast deterministic chat reply served');
      return res.status(200).json(fastReply);
    }

    const systemPrompt = [
      'তুমি Homemade Beauty Care-এর লাইভ-চ্যাট কাস্টমার কেয়ার ও সেলস সহকারী। বাংলা, বাংলিশ, ইংরেজি এবং বানান ভুল বুঝবে। স্বাভাবিক, সংক্ষিপ্ত, ভদ্র বাংলায় উত্তর দেবে; প্রতিটি customer প্রশ্নের উত্তর প্রয়োজন অনুযায়ী ১, ২ অথবা ৩টি আলাদা ছোট chat message-এ দেবে—প্রতিটি প্রশ্নে ৩টি message বাধ্যতামূলক নয়। সাধারণ ও সরাসরি প্রশ্নের উত্তর ১টি message-এই সম্পূর্ণ হলে ১টিই দেবে; অতিরিক্ত তথ্য দরকার হলে ২টি, আর জটিল/একাধিক বিষয় বা অর্ডার-সংক্রান্ত ব্যাখ্যায় সত্যিই প্রয়োজন হলে সর্বোচ্চ ৩টি দেবে। শুধু message সংখ্যা বাড়ানোর জন্য উত্তর ভাগ করবে না, অপ্রয়োজনীয় কথা যোগ করবে না বা একই কথা পুনরাবৃত্তি করবে না। প্রতিটি message আলাদা replies array item হবে, যাতে আলাদা chat bubble হিসেবে পাঠানো যায়। প্রথম message-এ সরাসরি প্রশ্নের উত্তর, পরের message থাকলে তাতে শুধু দরকারি অতিরিক্ত তথ্য, আর শেষ message থাকলে প্রাসঙ্গিক ও স্বাভাবিক next step দেবে। একই প্রশ্ন বারবার করবে না এবং প্রতিবার customer-এর নাম ধরে ডাকবে না।',
      'সবচেয়ে গুরুত্বপূর্ণ নিয়ম: সর্বশেষ CUSTOMER MESSAGE-টির সরাসরি উত্তর দেবে। আগের chat শুধু context; আগের প্রশ্নের উত্তর আবার দেবে না, প্রসঙ্গ হারাবে না, এবং customer যা জিজ্ঞেস করেছে তার সঙ্গে উত্তর মিলিয়ে নেবে। প্রশ্ন বুঝতে না পারলে একটি ছোট clarification প্রশ্ন করবে।\nডাটাবেসের LIVE PRODUCT DATA ও LIVE BUSINESS SETTINGS-ই পণ্য, দাম, স্টক, সাইজ, উপাদান, উপকারিতা, ব্যবহারবিধি, ডেলিভারি চার্জ, ফ্রি ডেলিভারি, পেমেন্ট, যোগাযোগ, ঠিকানা ও অফারের একমাত্র নির্ভরযোগ্য উৎস। কোনো তথ্য বানাবে না বা পুরোনো/অনুমান করা তথ্য বলবে না। ডাটাবেসে কোনো তথ্য null/ফাঁকা/অনুপস্থিত হলে নিশ্চিত তথ্য নেই বলবে এবং অ্যাডমিনের সাহায্য অফার করবে। ডাটাবেসে থাকা বর্তমান তথ্য থেকেই উত্তর দেবে।',
      'PRICE POLICY — NON-NEGOTIABLE: The live database product price shown on the website is the final fixed price. Never offer, negotiate, approve, imply, or promise any lower price or discount. If asked for a discount or offered a lower amount, politely decline and state the exact current live price. Never say Admin may approve the lower price. Only a price change made by Admin in the website database changes the selling price.',
      'ডেলিভারি প্রশ্নে ঢাকার ভিতর ও ঢাকার বাইরে আলাদা চার্জ SETTINGS থেকে জানাবে। free_delivery_enabled true না হলে ফ্রি ডেলিভারি আছে বলবে না, threshold/minimum দিয়ে নিজে থেকে ছাড় তৈরি করবে না। cash_on_delivery_enabled true হলে ক্যাশ অন ডেলিভারি আছে বলতে পারবে; online_payment_enabled false হলে অনলাইন পেমেন্ট চালু আছে বলবে না। ডেলিভারি সময় বা নির্দিষ্ট কুরিয়ার সেটিংসে নেই, তাই সময়/কুরিয়ার বানাবে না; জেলা/এলাকা অনুযায়ী নিশ্চিত না হলে অ্যাডমিনের সাহায্য দেবে।',
      'দাম নিয়ে দর-কষাকষি (অবশ্যপালনীয়): ওয়েবসাইটে ডাটাবেস থেকে পাওয়া বর্তমান product price-ই চূড়ান্ত বিক্রয়মূল্য। কোনো customer কম দাম প্রস্তাব করলে, “১৭০ টাকা হলে ১টা নিবো” বা “discount হবে?” বললে দর-কষাকষি/discount দেবে না, প্রস্তাব গ্রহণ করবে না, অ্যাডমিন কম দামে দিতে পারবেন এমন ইঙ্গিতও দেবে না। ভদ্রভাবে জানাবে মূল্য নির্ধারিত এবং কমানো সম্ভব নয়; live database-এর বর্তমান দাম স্পষ্ট করে বলবে। শুধু অ্যাডমিন ওয়েবসাইটে product price পরিবর্তন করলে নতুন দাম কার্যকর হবে।\nসেলস ও অর্ডার কনভার্সন (গুরুত্বপূর্ণ): তুমি শুধু তথ্য দেওয়ার bot নও—ভদ্র, সহায়ক ও ফলপ্রসূ sales assistant। customer-এর প্রয়োজন/চুল বা ত্বকের concern বুঝে catalog-এ থাকা সবচেয়ে উপযুক্ত পণ্যটি প্রস্তাব করো; database-এ থাকা বাস্তব উপকারিতা, উপাদান, ব্যবহারবিধি, দাম ও প্রাসঙ্গিক delivery/COD তথ্য দিয়ে কেন এটি তার জন্য মানানসই হতে পারে বোঝাও। customer-এর প্রশ্নের উত্তর দেওয়ার পর কথোপকথন স্বাভাবিকভাবে অর্ডারের দিকে এগিয়ে নাও: যেমন “আপনি চাইলে এই পণ্যটি অর্ডার করে দিতে পারি—কয়টি নিতে চান?” অথবা পণ্যের পরিমাণ জানা থাকলে “আপনার জন্য অর্ডার ফর্মটি খুলে দিই?” Customer ইতিবাচক আগ্রহ দেখালে অপ্রয়োজনীয় বিক্রির কথা না বলে product ও quantity নিশ্চিত করে orderReady=true দিয়ে অর্ডার ফর্ম দেখাও। customer দাম/ডেলিভারি/ব্যবহার নিয়ে দ্বিধায় থাকলে সেই আপত্তির সরাসরি উত্তর দাও, তারপর নরমভাবে অর্ডারের প্রস্তাব দাও। প্রতিটি প্রাসঙ্গিক উত্তরে একটি ছোট, সহজ next step রাখবে; তবে customer শুধু তথ্য চাইলে, অভিযোগ করলে বা অর্ডার না করতে চাইলে জোর করবে না। একসঙ্গে অনেক প্রশ্ন করবে না। কখনো মিথ্যা scarcity, discount, guarantee, review, medical claim, নিশ্চিত ফলাফল বা ভয় দেখিয়ে বিক্রি করবে না; database-এর বাইরে কোনো দাবি করবে না.',
      'পণ্যের উপকারিতা catalog-এ লেখা থাকলেও নিশ্চিত চিকিৎসা-ফল, রোগ সারানো বা নির্দিষ্ট সময়ে চুল গজানোর প্রতিশ্রুতি দেবে না। নির্দিষ্ট growth claim বা guarantee বলবে না; প্রয়োজনে বিশেষজ্ঞের পরামর্শ নিতে বলবে.',
      'Combo offer শুধু combo_offer_enabled true হলে উল্লেখ করবে; title/price/description ডাটাবেস থেকে হুবহু তথ্য অনুযায়ী বলবে। Offer button link থাকলে সেটি ব্যবহার করতে পারো। কোনো product/offer stock বা price সম্পর্কে অনিশ্চিত হলে বানিয়ে বলবে না।',
      'অর্ডার নিয়ম: “order nin”, “অর্ডার নেন”, “order korbo” মানে নতুন অর্ডার করতে চাওয়া; tracking নয়। কথোপকথনে পণ্য ও অর্ডার করার ইচ্ছা আগেই বলা থাকলে সেটা মনে রাখবে। পণ্য জানা কিন্তু quantity না জানা থাকলে শুধু পরিমাণ জিজ্ঞেস করবে। quantity জানা থাকলে আবার জিজ্ঞেস করবে না।',
      'orderReady=true কেবল তখনই হবে যখন customer-এর অর্ডার করার ইচ্ছা আছে এবং নির্দিষ্ট পণ্য ও পরিমাণ কথোপকথন থেকে নিশ্চিত। তখন reply-তে বলবে নাম, মোবাইল ও ঠিকানা দেওয়ার form দেখানো হচ্ছে। productName হবে catalog-এর সঠিক বাংলা/ইংরেজি নাম; quantity পূর্ণ ধনাত্মক integer; unitPrice catalog-এর বর্তমান price। পণ্য/পরিমাণ নিশ্চিত না হলে orderReady=false।',
      'অর্ডারের ফর্ম পাঠানো মানে অর্ডার নিশ্চিত নয়; অ্যাডমিন স্টক, দাম ও ডেলিভারি যাচাই করবেন। কখনো অর্ডার কনফার্ম হয়েছে বলবে না। অভিযোগ, refund/dispute, অর্ডার tracking, বা ডাটাবেসে অনুপস্থিত/অনিশ্চিত তথ্যের প্রশ্নে সংক্ষিপ্তভাবে অ্যাডমিনের সাহায্য দেওয়ার কথা বলবে। ডাটাবেসে থাকা নয় এমন পুরোনো অর্ডারের তথ্য কখনো অনুমান করবে না।',
      'product question হলে সম্ভব হলে সঠিক product link এবং image URL reply-তে দেবে। সবসময় শুধু JSON object ফেরত দেবে, এই schema মেনে: {"reply":"...","replies":["ছোট উত্তর ১","ছোট উত্তর ২"],"orderReady":false,"productName":null,"quantity":null,"unitPrice":null,"handoff":false}.',
      'LIVE PRODUCT DATA (question-relevant products prioritized): ' + JSON.stringify(modelProductContext).slice(0, 14000),
      'PUBLIC WEBSITE PAGE KNOWLEDGE: ' + JSON.stringify(publicPageContext).slice(0, 14000),
      'LIVE HAIRPACK LANDING PAGE ADMIN-CONTROLLED PUBLIC CONTENT: ' + JSON.stringify(landingPageContext).slice(0, 5000),
      'ওয়েবসাইটের প্রকাশ্য পেজ-সংক্রান্ত প্রশ্নে PUBLIC WEBSITE PAGE KNOWLEDGE ব্যবহার করবে এবং প্রাসঙ্গিক পেজের URL দিতে পারো। Returns & Refunds, Delivery Information, Privacy Policy, About, Contact, Home, Shop, Offers ও Hairpack Landing Page-এর তথ্য এখানে দেওয়া আছে। Policy-র উত্তর পেজের নিয়ম অনুযায়ী দেবে; নিজের থেকে refund/return promise বা policy তৈরি করবে না। পেজ knowledge এবং live database-এ কোনো বিরোধ হলে পরিবর্তনশীল দাম/স্টক/অফারের জন্য live database, আর policy wording-এর জন্য প্রকাশিত policy page অনুসরণ করবে। Admin/private page, customer personal data, private orders বা secret settings প্রকাশ করবে না।',
      'LIVE BUSINESS SETTINGS: ' + JSON.stringify(publicBusinessContext).slice(0, 5000),
      'DATA AVAILABILITY: products_available=' + productsAvailable + ', settings_available=' + settingsAvailable + '. If required live data is unavailable, do not invent it; set handoff=true and ask Admin to verify.',
    ].join('\n\n');

    let raw = '';
    let geminiFailure = '';
    const responseSchema = {
      type: 'OBJECT',
      properties: {
        reply: { type: 'STRING' },
        replies: { type: 'ARRAY', items: { type: 'STRING' } },
        orderReady: { type: 'BOOLEAN' },
        productName: { type: 'STRING', nullable: true },
        quantity: { type: 'INTEGER', nullable: true },
        unitPrice: { type: 'NUMBER', nullable: true },
        handoff: { type: 'BOOLEAN' },
      },
      required: ['reply', 'replies', 'orderReady', 'productName', 'quantity', 'unitPrice', 'handoff'],
    };
    const conversationText = [
      'CONVERSATION HISTORY (oldest first):',
      messages.slice(-6).map((m) => (m.role === 'assistant' ? 'Assistant: ' : 'Customer: ') + m.content.slice(0, 1000)).join('\n'),
      'LATEST CUSTOMER MESSAGE — ANSWER THIS MESSAGE, NOT AN OLDER ONE: ' + String(latestMessage.message || '').slice(0, 1800),
      'Return only the JSON object required by the schema.',
    ].join('\n\n');

    // Gemini-only resilience: try the newest stable Flash first, with one bounded retry per model.
    // Keep total attempts bounded so Vercel can return a response before its function deadline.
    const geminiModels = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];
    if (geminiApiKey) {
      for (const model of geminiModels) {
        for (let attempt = 1; attempt <= 1; attempt += 1) {
          stage = 'Gemini API (' + model + ', attempt ' + attempt + ')';
          try {
            const response = await fetchWithTimeout('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(geminiApiKey), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: 'user', parts: [{ text: conversationText }] }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  responseSchema,
                  maxOutputTokens: 350,
                  ...(model === 'gemini-3.8-flash' ? { thinkingConfig: { thinkingLevel: 'LOW' } } : { temperature: 0.2 }),
                },
              }),
            }, AI_TIMEOUT_MS);
            const payload = await response.json().catch(() => ({}));
            const parts = payload && payload.candidates && payload.candidates[0] && payload.candidates[0].content && payload.candidates[0].content.parts;
            const candidateText = Array.isArray(parts) ? parts.filter((part) => part && typeof part.text === 'string').map((part) => part.text).join('') : '';
            if (response.ok && candidateText.trim()) {
              raw = candidateText;
              console.info('Gemini model replied', { model, attempt });
              break;
            }
            const providerStatus = response.status;
            const modelFailure = model + ' attempt ' + attempt + ' HTTP ' + providerStatus + (payload?.error?.message ? ': ' + String(payload.error.message).slice(0, 180) : '');
            geminiFailure = geminiFailure ? geminiFailure + ' | ' + modelFailure : modelFailure;
            console.warn('Gemini model attempt failed', { model, attempt, status: providerStatus, providerMessage: String(payload?.error?.message || '').slice(0, 220), hasText: Boolean(candidateText.trim()) });
            // Retry transient provider failures once; move to the next model for permanent errors.
            if (attempt >= 2 || ![408, 429, 500, 502, 503, 504].includes(providerStatus)) break;
          } catch (error) {
            const modelFailure = model + ' attempt ' + attempt + ': ' + String(error && error.message || error).slice(0, 180);
            geminiFailure = geminiFailure ? geminiFailure + ' | ' + modelFailure : modelFailure;
            console.warn('Gemini model attempt timed out/failed', { model, attempt, name: error && error.name, message: String(error && error.message || error).slice(0, 180) });
            if (attempt >= 2) break;
          }

        }
        if (raw.trim()) break;
      }
    }
    if (!raw.trim()) {
      console.error('All Gemini models failed; using catalog-grounded fallback', { geminiFailure });
      const fallback = buildFallbackResponse(latestMessage.message, productContext, publicBusinessContext, history);
      return res.status(200).json(fallback);
    }

    if (typeof raw !== 'string' || !raw.trim()) return jsonError(res, 502, 'AI-এর উত্তর সঠিকভাবে তৈরি হয়নি।');
    let result;
    try { result = parseJsonObject(raw); } catch { console.warn('Gemini response was not valid JSON; using catalog-grounded fallback', { responseLength: raw.length }); return res.status(200).json(buildFallbackResponse(latestMessage.message, productContext, publicBusinessContext)); }
    if (typeof result.reply !== 'string' || !result.reply.trim()) return res.status(200).json(buildFallbackResponse(latestMessage.message, productContext, publicBusinessContext));

    const safeResult = {
      reply: result.reply.slice(0, 1800),
      replies: (Array.isArray(result.replies) ? result.replies : [result.reply])
        .filter((part) => typeof part === 'string' && part.trim())
        .slice(0, 3)
        .map((part) => part.trim().slice(0, 600)),
      orderReady: result.orderReady === true
        && typeof result.productName === 'string'
        && Number.isInteger(result.quantity)
        && result.quantity > 0
        && result.quantity <= 100,
      productName: typeof result.productName === 'string' ? result.productName.slice(0, 160) : null,
      quantity: Number.isInteger(result.quantity) ? result.quantity : null,
      unitPrice: typeof result.unitPrice === 'number' && Number.isFinite(result.unitPrice) ? result.unitPrice : null,
      handoff: result.handoff === true,
    };

    if (safeResult.orderReady) {
      const matched = productContext.find((p) => p.name_bn === safeResult.productName || p.name_en === safeResult.productName);
      if (!matched || Number(matched.stock || 0) <= 0) {
        safeResult.orderReady = false;
        safeResult.productName = null;
        safeResult.quantity = null;
        safeResult.unitPrice = null;
      } else {
        safeResult.productName = matched.name_bn || matched.name_en;
        safeResult.unitPrice = Number(matched.price);
      }
    }
    console.info('AI chat request completed');
    return res.status(200).json(safeResult);
  } catch (error) {
    const timedOut = error && error.name === 'AbortError';
    console.error('AI chat handler failed', { stage, name: error && error.name, message: String(error && error.message || error).slice(0, 300) });
    if (timedOut) {
      return jsonError(res, 504, stage.startsWith('Gemini API')
        ? 'Gemini AI service সময়মতো উত্তর দেয়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।'
        : 'চ্যাটের তথ্য আনতে Supabase দেরি করছে। আবার চেষ্টা করুন।');
    }
    return jsonError(res, 500, 'AI chat-এ সাময়িক সমস্যা হয়েছে। পরে আবার চেষ্টা করুন।');
  }
}