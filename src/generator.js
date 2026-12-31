'use strict';
const crypto = require('node:crypto');
const FIRST = ['Arif','Rahim','Karim','Hasan','Tanvir','Rakib','Sakib','Naim','Fahim','Imran','Shakil','Mehedi','Rifat','Sabbir','Jahid','Nusrat','Farhana','Sharmin','Priya','Anika','Mim','Tania','Ruma','Shirin','Alex','David','Michael','Sarah','Emma','Liam','Noah','Olivia','James','Sophia','Lucas','Mia','Ethan','Ava','Omar','Yusuf','Layla','Zara','Adam','Elena','Ivan','Anna','Chen','Wei','Kenji','Yuki'];
const EXTRA_NAMES = [
'Arian','Ariim','Ariin','Ariul','Ariat','Ariek','Arion','Ariar','Arier','Aria',
'Rahan','Rahim','Rahin','Rahul','Rahat','Rahek','Rahon','Rahar','Raher','Raha',
'Karan','Karim','Karin','Karul','Karat','Karek','Karon','Karar','Karer','Kara',
'Hasan','Hasim','Hasin','Hasul','Hasat','Hasek','Hason','Hasar','Haser','Hasa',
'Tanan','Tanim','Tanin','Tanul','Tanat','Tanek','Tanon','Tanar','Taner','Tana',
'Rakan','Rakim','Rakin','Rakul','Rakat','Rakek','Rakon','Rakar','Raker','Raka',
'Sakan','Sakim','Sakin','Sakul','Sakat','Sakek','Sakon','Sakar','Saker','Saka',
'Naian','Naiim','Naiin','Naiul','Naiat','Naiek','Naion','Naiar','Naier','Naia',
'Fahan','Fahim','Fahin','Fahul','Fahat','Fahek','Fahon','Fahar','Faher','Faha',
'Imran','Imrim','Imrin','Imrul','Imrat','Imrek','Imron','Imrar','Imrer','Imra',
'Shaan','Shaim','Shain','Shaul','Shaat','Shaek','Shaon','Shaar','Shaer','Shaa',
'Mehan','Mehim','Mehin','Mehul','Mehat','Mehek','Mehon','Mehar','Meher','Meha',
'Rifan','Rifim','Rifin','Riful','Rifat','Rifek','Rifon','Rifar','Rifer','Rifa',
'Saban','Sabim','Sabin','Sabul','Sabat','Sabek','Sabon','Sabar','Saber','Saba',
'Jahan','Jahim','Jahin','Jahul','Jahat','Jahek','Jahon','Jahar','Jaher','Jaha',
'Nusan','Nusim','Nusin','Nusul','Nusat','Nusek','Nuson','Nusar','Nuser','Nusa',
'Faran','Farim','Farin','Farul','Farat','Farek','Faron','Farar','Farer','Fara',
'Sharan','Sharim','Sharin','Sharul','Sharat','Sharek','Sharon','Sharar','Sharer','Shara',
'Prian','Priim','Priin','Priul','Priat','Priek','Prion','Priar','Prier','Pria',
'Anian','Aniim','Aniin','Aniul','Aniat','Aniek','Anion','Aniar','Anier','Ania',
'Ruman','Rumim','Rumin','Rumul','Rumat','Rumek','Rumon','Rumar','Rumer','Ruma',
'Shian','Shiim','Shiin','Shiul','Shiat','Shiek','Shion','Shiar','Shier','Shia',
'Alean','Aleim','Alein','Aleul','Aleat','Aleek','Aleon','Alear','Aleer','Alea',
'Davan','Davim','Davin','Davul','Davat','Davek','Davon','Davar','Daver','Dava',
'Mican','Micim','Micin','Micul','Micat','Micek','Micon','Micar','Micer','Mica',
'Saran','Sarim','Sarin','Sarul','Sarat','Sarek','Saron','Sarar','Sarer','Sara',
'Emman','Emmim','Emmin','Emmul','Emmat','Emmek','Emmon','Emmar','Emmer','Emma',
'Liaan','Liaim','Liain','Liaul','Liaat','Liaek','Liaon','Liaar','Liaer','Liaa',
'Noaan','Noaim','Noain','Noaul','Noaat','Noaek','Noaon','Noaar','Noaer','Noaa',
'Olian','Oliim','Oliin','Oliul','Oliat','Oliek','Olion','Oliar','Olier','Olia',
'Jaman','Jamim','Jamin','Jamul','Jamat','Jamek','Jamon','Jamar','Jamer','Jama',
'Sopan','Sopim','Sopin','Sopul','Sopat','Sopek','Sopon','Sopar','Soper','Sopa',
'Lucan','Lucim','Lucin','Lucul','Lucat','Lucek','Lucon','Lucar','Lucer','Luca',
'Ethan','Ethim','Ethin','Ethul','Ethat','Ethek','Ethon','Ethar','Ether','Etha',
'Omaan','Omaim','Omain','Omaul','Omaat','Omaek','Omaon','Omaar','Omaer','Omaa',
'Yusan','Yusim','Yusin','Yusul','Yusat','Yusek','Yuson','Yusar','Yuser','Yusa',
'Layan','Layim','Layin','Layul','Layat','Layek','Layon','Layar','Layer','Laya',
'Zaran','Zarim','Zarin','Zarul','Zarat','Zarek','Zaron','Zarar','Zarer','Zara',
'Adaan','Adaim','Adain','Adaul','Adaat','Adaek','Adaon','Adaar','Adaer','Adaa',
'Elean','Eleim','Elein','Eleul','Eleat','Eleek','Eleon','Elear','Eleer','Elea',
'Ivaan','Ivaim','Ivain','Ivaul','Ivaat','Ivaek','Ivaon','Ivaar','Ivaer','Ivaa',
'Annan','Annim','Annin','Annul','Annat','Annek','Annon','Annar','Anner','Anna',
'Kenan','Kenim','Kenin','Kenul','Kenat','Kenek','Kenon','Kenar','Kener','Kena',
'Yukan','Yukim','Yukin','Yukul','Yukat','Yukek','Yukon','Yukar','Yuker','Yuka',
'Bilan','Bilim','Bilin','Bilul','Bilat','Bilek','Bilon','Bilar','Biler','Bila',
'Kaman','Kamim','Kamin','Kamul','Kamat','Kamek','Kamon','Kamar','Kamer','Kama',
'Nasan','Nasim','Nasin','Nasul','Nasat','Nasek','Nason','Nasar','Naser','Nasa',
'Rasan','Rasim','Rasin','Rasul','Rasat','Rasek','Rason','Rasar','Raser','Rasa',
'Selan','Selim','Selin','Selul','Selat','Selek','Selon','Selar','Seler','Sela',
'Taman','Tamim','Tamin','Tamul','Tamat','Tamek','Tamon','Tamar','Tamer','Tama',
];
FIRST.push(...EXTRA_NAMES);
const pick = (arr) => arr[crypto.randomInt(arr.length)];

// Unique fictional identities within a batch and against `usedIds`.
function generateIdentities(count, usedIds = new Set()) {
  const out = [], names = new Set(), displays = new Set(), ids = new Set(usedIds);
  while (out.length < count) {
    let name = pick(FIRST);
    if (names.has(name)) name = `${name} ${String.fromCharCode(65 + crypto.randomInt(26))}`;
    if (names.has(name)) continue;
    let id;
    do { id = String(crypto.randomInt(100000, 1000000000)); } while (ids.has(id));
    names.add(name); ids.add(id);
    // Masked display like Ir•••; widen if that prefix is already used in batch.
    let display = `${name.slice(0, 2)}•••`;
    if (displays.has(display)) display = `${name.slice(0, 3)}•••`;
    if (displays.has(display)) display = `${name}•••`;
    displays.add(display);
    out.push({ buyer: display, userId: id });
  }
  return out;
}

// 868612345 -> 8686••• (unique internally, masked in the post)
const maskUserId = (id) => `${String(id).slice(0, 4)}•••`;

const randomMethod = () => (crypto.randomInt(2) ? 'Wallet' : 'Binance Pay');
function formatPost({ product, price, buyer, userId, method }, { buyUrl = 'https://t.me/AIToolsBDStoreBot' } = {}) {
  return [
    '🎉✨ 𝐍𝐞𝐰 𝐏𝐮𝐫𝐜𝐡𝐚𝐬𝐞 𝐂𝐨𝐦𝐩𝐥𝐞𝐭𝐞𝐝! ✨🎉',
    `👤 Buyer: ${buyer} (ID: ${maskUserId(userId)})`,
    `🛍 Product: ${product}`,
    `💰 Total: ${price} USDT`,
    `💳 Method: ${method || randomMethod()}`,
    '⚡🚀 Instant Delivery 24/7 🔥',
    `🛒 Buy: ${buyUrl}`,
    'ℹ️ Demo',
  ].join('\n');
}
const DEPOSIT_AMOUNTS = [1, 1.5, 2, 3, 5, 7, 10, 15, 20];
const randomDepositAmount = () => {
  const base = DEPOSIT_AMOUNTS[crypto.randomInt(DEPOSIT_AMOUNTS.length)];
  const cents = [0, 0, 0, 50][crypto.randomInt(4)];
  return (base + cents / 100).toFixed(2);
};

function formatDepositPost({ amount, buyer, userId, method }, { buyUrl = 'https://t.me/AIToolsBDStoreBot' } = {}) {
  return [
    '💰✨ 𝐍𝐞𝐰 𝐃𝐞𝐩𝐨𝐬𝐢𝐭 𝐂𝐨𝐦𝐩𝐥𝐞𝐭𝐞𝐝! ✨💰',
    `👤 User: ${buyer} (ID: ${maskUserId(userId)})`,
    `💰 Total: ${amount} USDT`,
    `💳 Method: Binance Pay`,
    '⚡🚀 Instant Delivery 24/7 🔥',
    `🛒 Buy: ${buyUrl}`,
    'ℹ️ Demo',
  ].join('\n');
}
// Real product promo post (no buyer): used by the auto scheduler.
function formatPromoPost({ name, price, stock, discountLabel }, { buyUrl = 'https://t.me/AIToolsBDStoreBot' } = {}) {
  const lines = [
    `🔥 ${name}`,
    `💰 Price: ${price} USDT${discountLabel ? ` (${discountLabel})` : ''}`,
  ];
  if (typeof stock === 'number' && stock > 0) lines.push(`📦 Stock: ${stock} available`);
  lines.push('⚡🚀 Instant Delivery 24/7 🔥', `🛒 Buy: ${buyUrl}`);
  return lines.join('\n');
}
function formatApiPost({ product }, config = {}) {
  const buyUrl = config.buyUrl || 'https://t.me/AIToolsBDStoreBot';
  return [
    '👑🎉✨ 𝐀𝐏𝐈 𝐏𝐮𝐫𝐜𝐡𝐚𝐬𝐞 𝐂𝐨𝐦𝐩𝐥𝐞𝐭𝐞𝐝! ✨🎉👑',
    '━━━━━━━━━━━━━━━',
    `📦🛍 𝐏𝐫𝐨𝐝𝐮𝐜𝐭: ${product}`,
    '✅⚡🚀 𝐃𝐞𝐥𝐢𝐯𝐞𝐫𝐞𝐝 𝐈𝐧𝐬𝐭𝐚𝐧𝐭𝐥𝐲 🔥💎',
    '━━━━━━━━━━━━━━━',
    `🛒💎 𝐁𝐮𝐲: ${buyUrl}`,
    'ℹ️ Demo',
  ].join('\n');
}
module.exports = { formatApiPost, generateIdentities, formatPost, formatDepositPost, formatPromoPost, randomDepositAmount, randomMethod, maskUserId };
