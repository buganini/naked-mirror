// Secondary-language names for the parts (shown in brackets after the English name) and the part-type line
// of the tooltip. The English names are the anatomical atlas's own, e.g. "Long head of biceps femoris · left".

// Traditional Chinese (Taiwan). Whole names first; composite names are assembled by the rules below.
const ZH = {
  // Skull and face
  'frontal bone': '額骨', 'parietal bone': '頂骨', 'occipital bone': '枕骨', 'temporal bone': '顳骨', 'sphenoid bone': '蝶骨',
  ethmoid: '篩骨', maxilla: '上頜骨', mandible: '下頜骨', 'zygomatic bone': '顴骨', 'nasal bone': '鼻骨', 'lacrimal bone': '淚骨',
  'palatine bone': '腭骨', vomer: '犁骨', 'inferior nasal concha': '下鼻甲', 'hyoid bone': '舌骨', 'thyroid cartilage': '甲狀軟骨',
  'set of nasal cartilages': '鼻軟骨',
  // Trunk
  atlas: '寰椎 (第一頸椎)', axis: '樞椎 (第二頸椎)', sacrum: '薦骨', 'hip bone': '髖骨', manubrium: '胸骨柄', 'body of sternum': '胸骨體',
  'xiphoid process': '劍突', clavicle: '鎖骨', scapula: '肩胛骨', 'costal cartilage': '肋軟骨',
  // Limbs
  humerus: '肱骨', radius: '橈骨', ulna: '尺骨', scaphoid: '舟狀骨', lunate: '月狀骨', triquetral: '三角骨', pisiform: '豆狀骨',
  trapezium: '大多角骨', trapezoid: '小多角骨', capitate: '頭狀骨', hamate: '鉤狀骨',
  femur: '股骨', patella: '髕骨', tibia: '脛骨', fibula: '腓骨', talus: '距骨', calcaneus: '跟骨', 'navicular bone of foot': '足舟骨',
  'cuboid bone': '骰骨', 'medial cuneiform bone': '內側楔骨', 'intermediate cuneiform bone': '中間楔骨', 'lateral cuneiform bone': '外側楔骨',
  'sesamoid bone of foot': '足種子骨',
  // Ligaments, tendons, membranes
  'calcaneal tendon': '跟腱 (阿基里斯腱)', 'inguinal ligament': '腹股溝韌帶', 'long plantar ligament': '足底長韌帶',
  'intermediate tendon': '中間腱', 'linea alba': '白線', 'iliotibial tract': '髂脛束', 'aponeurosis of epicranius': '帽狀腱膜',
  'flexor retinaculum of wrist': '屈肌支持帶', 'interosseous membrane of forearm': '前臂骨間膜', 'interosseous membrane of leg': '小腿骨間膜',
  'tendinous arch of levator ani': '提肛肌腱弓',
  // Face and jaw muscles
  frontalis: '額肌', occipitalis: '枕肌', temporoparietalis: '顳頂肌', 'orbicularis oculi': '眼輪匝肌', 'orbicularis oris': '口輪匝肌',
  'corrugator supercilii': '皺眉肌', procerus: '降眉間肌', nasalis: '鼻肌', 'depressor septi nasi': '降鼻中隔肌',
  'levator labii superioris': '提上唇肌', 'levator labii superioris alaeque nasi': '提上唇鼻翼肌', 'levator anguli oris': '提口角肌',
  'zygomaticus major': '顴大肌', 'zygomaticus minor': '顴小肌', risorius: '笑肌', buccinator: '頰肌', 'depressor anguli oris': '降口角肌',
  'depressor labii inferioris': '降下唇肌', mentalis: '頦肌', platysma: '頸闊肌', masseter: '咬肌', temporalis: '顳肌',
  'medial pterygoid': '翼內肌', 'lateral pterygoid': '翼外肌',
  // Neck
  sternocleidomastoid: '胸鎖乳突肌', digastric: '二腹肌', mylohyoid: '下頜舌骨肌', geniohyoid: '頦舌骨肌', stylohyoid: '莖突舌骨肌',
  omohyoid: '肩胛舌骨肌', sternohyoid: '胸骨舌骨肌', sternothyroid: '胸骨甲狀肌', thyrohyoid: '甲狀舌骨肌',
  'scalenus anterior': '前斜角肌', 'scalenus medius': '中斜角肌', 'scalenus posterior': '後斜角肌', 'longus colli': '頸長肌',
  'longus capitis': '頭長肌', 'rectus capitis anterior': '頭前直肌', 'rectus capitis lateralis': '頭外側直肌',
  'rectus capitis posterior major': '頭後大直肌', 'rectus capitis posterior minor': '頭後小直肌',
  'obliquus capitis inferior': '頭下斜肌', 'obliquus capitis superior': '頭上斜肌',
  // Back
  trapezius: '斜方肌', 'latissimus dorsi': '背闊肌', 'levator scapulae': '提肩胛肌', 'rhomboid major': '大菱形肌', 'rhomboid minor': '小菱形肌',
  'serratus posterior inferior': '下後鋸肌', 'serratus posterior superior': '上後鋸肌', 'splenius capitis': '頭夾肌', 'splenius cervicis': '頸夾肌',
  'iliocostalis cervicis': '頸髂肋肌', 'iliocostalis lumborum': '腰髂肋肌', 'iliocostalis thoracis': '胸髂肋肌',
  'longissimus capitis': '頭最長肌', 'longissimus cervicis': '頸最長肌', 'longissimus thoracis': '胸最長肌',
  'spinalis cervicis': '頸棘肌', 'spinalis thoracis': '胸棘肌', 'semispinalis capitis': '頭半棘肌', 'semispinalis cervicis': '頸半棘肌',
  'semispinalis thoracis': '胸半棘肌', multifidus: '多裂肌', 'cervical rotator': '頸迴旋肌', 'thoracic rotator': '胸迴旋肌', 'lumbar rotator': '腰迴旋肌',
  'anterior cervical intertransversarii': '頸橫突間前肌', 'posterior cervical intertransversarii': '頸橫突間後肌',
  'lateral lumbar intertransversarius muscles': '腰橫突間外側肌', 'medial lumbar intertransversarius muscles': '腰橫突間內側肌',
  'interspinales cervicis': '頸棘間肌', 'interspinales lumborum': '腰棘間肌', 'interspinales thoracis': '胸棘間肌',
  'levatores costarum breves': '提肋短肌', 'levatores costarum longi': '提肋長肌', 'quadratus lumborum': '腰方肌',
  // Chest and abdomen
  'pectoralis major': '胸大肌', 'pectoralis minor': '胸小肌', subclavius: '鎖骨下肌', 'serratus anterior': '前鋸肌',
  'external intercostal muscle': '肋間外肌', 'internal intercostal muscle': '肋間內肌', 'innermost intercostal muscle': '肋間最內肌',
  'transversus thoracis': '胸橫肌', diaphragm: '橫膈', 'rectus abdominis': '腹直肌', 'external oblique': '腹外斜肌', 'internal oblique': '腹內斜肌',
  'transversus abdominis': '腹橫肌', pyramidalis: '錐狀肌',
  // Pelvic floor
  coccygeus: '尾骨肌', iliococcygeus: '髂尾肌', pubococcygeus: '恥尾肌', puborectalis: '恥骨直腸肌', 'external anal sphincter': '肛門外括約肌',
  // Shoulder and arm
  deltoid: '三角肌', supraspinatus: '棘上肌', 'infraspinatus muscle': '棘下肌', 'teres major': '大圓肌', 'teres minor': '小圓肌', subscapularis: '肩胛下肌',
  'biceps brachii': '肱二頭肌', 'triceps brachii': '肱三頭肌', brachialis: '肱肌', coracobrachialis: '喙肱肌', anconeus: '肘肌',
  brachioradialis: '肱橈肌', 'pronator teres': '旋前圓肌', 'pronator quadratus': '旋前方肌', supinator: '旋後肌',
  'flexor carpi radialis': '橈側屈腕肌', 'flexor carpi ulnaris': '尺側屈腕肌', 'palmaris longus': '掌長肌',
  'flexor digitorum superficialis': '屈指淺肌', 'flexor digitorum profundus': '屈指深肌', 'flexor pollicis longus': '屈拇長肌',
  'extensor carpi radialis longus': '橈側伸腕長肌', 'extensor carpi radialis brevis': '橈側伸腕短肌', 'extensor carpi ulnaris': '尺側伸腕肌',
  'extensor digitorum': '伸指肌', 'extensor digiti minimi': '伸小指肌', 'extensor indicis': '伸食指肌',
  'extensor pollicis longus': '伸拇長肌', 'extensor pollicis brevis': '伸拇短肌', 'abductor pollicis longus': '外展拇長肌',
  // Hand
  'abductor pollicis brevis': '外展拇短肌', 'flexor pollicis brevis': '屈拇短肌', 'opponens pollicis': '拇對掌肌', 'adductor pollicis': '內收拇肌',
  'abductor digiti minimi of hand': '手外展小指肌', 'flexor digiti minimi brevis of hand': '手屈小指短肌', 'opponens digiti minimi of hand': '小指對掌肌',
  'lumbricals of hand': '手蚓狀肌', 'dorsal interossei of hand': '手背側骨間肌', 'palmar interossei of hand': '掌側骨間肌',
  // Hip and thigh
  'gluteus maximus': '臀大肌', 'gluteus medius': '臀中肌', 'gluteus minimus': '臀小肌', 'tensor fasciae latae': '闊筋膜張肌', piriformis: '梨狀肌',
  'gemellus superior': '上孖肌', 'gemellus inferior': '下孖肌', 'obturator internus': '閉孔內肌', 'obturator externus': '閉孔外肌',
  'quadratus femoris': '股方肌', iliacus: '髂肌', 'psoas major': '腰大肌', sartorius: '縫匠肌', 'rectus femoris': '股直肌',
  'vastus lateralis': '股外側肌', 'vastus medialis': '股內側肌', 'vastus intermedius': '股中間肌', pectineus: '恥骨肌',
  'adductor longus': '內收長肌', 'adductor brevis': '內收短肌', 'adductor magnus': '內收大肌', 'adductor minimus': '內收小肌', gracilis: '股薄肌',
  'biceps femoris': '股二頭肌', semitendinosus: '半腱肌', semimembranosus: '半膜肌',
  // Leg and foot
  gastrocnemius: '腓腸肌', soleus: '比目魚肌', plantaris: '蹠肌', popliteus: '膕肌', 'tibialis anterior': '脛前肌', 'tibialis posterior': '脛後肌',
  'extensor digitorum longus': '伸趾長肌', 'extensor hallucis longus': '伸𧿹長肌', 'fibularis longus': '腓骨長肌', 'fibularis brevis': '腓骨短肌',
  'fibularis tertius': '第三腓骨肌', 'flexor digitorum longus': '屈趾長肌', 'flexor hallucis longus': '屈𧿹長肌',
  'extensor digitorum brevis': '伸趾短肌', 'extensor hallucis brevis': '伸𧿹短肌', 'abductor hallucis': '外展𧿹肌', 'adductor hallucis': '內收𧿹肌',
  'flexor hallucis brevis': '屈𧿹短肌', 'flexor digitorum brevis': '屈趾短肌', 'flexor accessorius': '蹠方肌',
  'abductor digiti minimi of foot': '足外展小趾肌', 'flexor digiti minimi brevis of foot': '足屈小趾短肌', 'opponens digiti minimi of foot': '小趾對蹠肌',
  'dorsal interossei of foot': '足背側骨間肌',
};

const ZH_ORDINAL = { first: '一', second: '二', third: '三', fourth: '四', fifth: '五', sixth: '六', seventh: '七', eighth: '八', ninth: '九', tenth: '十', eleventh: '十一', twelfth: '十二' };
const ORDINAL = Object.keys(ZH_ORDINAL).join('|');
const ZH_HEAD = {
  long: '長頭', short: '短頭', lateral: '外側頭', medial: '內側頭', deep: '深頭', superficial: '淺頭', oblique: '斜頭', transverse: '橫頭',
  humeral: '肱骨頭', ulnar: '尺骨頭', radial: '橈骨頭', humeroulnar: '肱尺頭', upper: '上頭', lower: '下頭',
};
const ZH_PART = {
  abdominal: '腹部', clavicular: '鎖骨部', sternocostal: '胸肋部', acromial: '肩峰部', spinal: '肩胛棘部', ascending: '升部 (下束)',
  descending: '降部 (上束)', transverse: '橫部 (中束)', deep: '深部', superficial: '淺部', orbital: '眶部', palpebral: '瞼部',
  'inferior oblique': '下斜部', 'superior oblique': '上斜部', 'vertical intermediate': '垂直部',
};
const ZH_DIGIT = {
  thumb: '拇指', 'index finger': '食指', 'middle finger': '中指', 'ring finger': '無名指', 'little finger': '小指',
  'big toe': '大腳趾', 'second toe': '第二趾', 'third toe': '第三趾', 'fourth toe': '第四趾', 'little toe': '小趾',
};
const ZH_TOOTH = { 'central incisor': '正中門齒', 'lateral incisor': '側門齒', canine: '犬齒', 'first premolar': '第一小臼齒', 'second premolar': '第二小臼齒', 'first molar': '第一大臼齒', 'second molar': '第二大臼齒' };
const ZH_SPINE = { cervical: '頸椎', thoracic: '胸椎', lumbar: '腰椎' };

// name: lower case, without its side
function zh(name) {
  if (ZH[name]) return ZH[name];
  let m;
  if ((m = name.match(/^set of (.+)$/))) return zh(m[1]);
  if ((m = name.match(/^intervertebral dis[ck] of (.+)$/))) return zh(m[1]) && `${zh(m[1]).replace(/ \(.+\)$/, '')}下方椎間盤`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) (cervical|thoracic|lumbar) vertebra$`)))) return `第${ZH_ORDINAL[m[1]]}${ZH_SPINE[m[2]]}`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) rib$`)))) return `第${ZH_ORDINAL[m[1]]}肋骨`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) costal cartilage$`)))) return `第${ZH_ORDINAL[m[1]]}肋軟骨`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) (metacarpal|metatarsal) bone$`)))) return `第${ZH_ORDINAL[m[1]]}${m[2] === 'metacarpal' ? '掌骨' : '蹠骨'}`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) lumbrical of foot$`)))) return `足第${ZH_ORDINAL[m[1]]}蚓狀肌`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) plantar interosseous of foot$`)))) return `第${ZH_ORDINAL[m[1]]}蹠側骨間肌`;
  if ((m = name.match(/^(proximal|middle|distal) phalanx of (.+)$/)) && ZH_DIGIT[m[2]]) return `${ZH_DIGIT[m[2]]}${{ proximal: '近節', middle: '中節', distal: '遠節' }[m[1]]}${/toe/.test(m[2]) ? '趾骨' : '指骨'}`;
  if ((m = name.match(/^(upper|lower) (?:(.+) )?secondary (.+) tooth$/))) {
    const tooth = ZH_TOOTH[`${m[2] ?? ''} ${m[3]}`.trim()];
    return tooth && `${m[1] === 'upper' ? '上' : '下'}顎${tooth}`;
  }
  if ((m = name.match(/^(.+) head of (.+)$/)) && ZH_HEAD[m[1]] && zh(m[2])) return `${zh(m[2])}${ZH_HEAD[m[1]]}`;
  if ((m = name.match(/^(.+) part of (.+)$/)) && ZH_PART[m[1]] && zh(m[2])) return `${zh(m[2])}${ZH_PART[m[1]]}`;
  if ((m = name.match(/^(anterior|posterior) belly of (.+)$/)) && zh(m[2])) return `${zh(m[2])}${m[1] === 'anterior' ? '前腹' : '後腹'}`;
  return null;
}

// label: "Name" or "Name · left"
function toZhTW(label) {
  const [name, side] = label.split(' · ');
  const base = zh(name.toLowerCase());
  if (!base) return null;
  return side ? `${side === 'left' ? '左' : '右'}${base}` : base;
}

export const LANGUAGES = { 'zh-TW': { name: '繁體中文', translate: toZhTW } };

// The secondary language to offer by default: the browser's first preferred language that is not English
// The words on the layer and region menus, which name what the hover names belong to
const MENU_WORDS = {
  'zh-TW': {
    Video: '影像', Bones: '骨骼', Cartilage: '軟骨', Muscles: '肌肉', 'Ligaments & tendons': '韌帶與肌腱', Landmarks: '特徵點',
    'Arms & hands': '手臂與手', Torso: '軀幹', 'Legs & feet': '腿與腳', Face: '臉',
    contracted: '收縮', stretched: '伸展',
  },
};
// A menu word with the second language after it in brackets, as part names are shown
export function menuWord(word, lang) {
  const other = MENU_WORDS[lang]?.[word];
  return other ? `${word} (${other})` : word;
}

export function detectLanguage() {
  for (const tag of navigator.languages ?? [navigator.language]) {
    if (/^zh\b/i.test(tag)) return 'zh-TW';
    if (/^en\b/i.test(tag)) continue;
  }
  return '';
}

export function withSecondary(label, lang) {
  const other = LANGUAGES[lang]?.translate(label);
  return other ? `${label} (${other})` : label;
}

// ---------- Part types ----------
// What kind of tissue a part is and, for muscles, how its fibres are arranged.

const SHAPES = {
  circular: ['circular (sphincter)', '環狀肌(括約肌)'],
  convergent: ['convergent (fan-shaped)', '扇形肌(匯聚肌)'],
  fusiform: ['fusiform (spindle)', '梭狀肌'],
  strap: ['parallel (strap)', '帶狀肌(平行肌)'],
  sheet: ['flat sheet', '闊肌(扁肌)'],
  quadrate: ['quadrate', '方形肌'],
  unipennate: ['unipennate', '單羽狀肌'],
  bipennate: ['bipennate', '雙羽狀肌'],
  multipennate: ['multipennate', '多羽狀肌'],
  dome: ['dome', '穹頂狀'],
};
// First match wins; the many small muscles of the back that fit none of these are left without a shape
const SHAPE_RULES = [
  ['circular', /orbicularis|sphincter/],
  ['dome', /diaphragm/],
  ['multipennate', /deltoid|subscapularis|multifidus|gluteus maximus/],
  ['bipennate', /rectus femoris|interossei|interosseous|flexor hallucis longus|soleus|gastrocnemius|tibialis posterior|infraspinatus|fibularis longus/],
  ['unipennate', /extensor digitorum longus|flexor pollicis longus|vastus|semimembranosus|tibialis anterior|fibularis|flexor digitorum|extensor hallucis|flexor carpi ulnaris|palmar/],
  ['convergent', /pectoralis|temporalis|latissimus|gluteus (medius|minimus)|trapezius|serratus anterior|iliacus|adductor (longus|magnus|pollicis|hallucis)|supraspinatus|piriformis/],
  ['quadrate', /quadratus|pronator quadratus|rhomboid|masseter|mentalis|thyrohyoid|accessorius/],
  ['sheet', /oblique$|transversus|platysma|frontalis|occipitalis|temporoparietalis|buccinator|mylohyoid|intercostal|serratus posterior|levator ani|coccygeus|nasalis/],
  ['fusiform', /biceps|triceps|brachialis|brachioradialis|psoas|teres|flexor carpi radialis|palmaris|extensor carpi|digastric|plantaris|coracobrachialis|pronator teres|lumbrical/],
  ['strap', /sartorius|gracilis|hyoid|sternothyroid|rectus abdominis|sternocleidomastoid|semitendinosus|zygomaticus|risorius|levator (anguli|labii|scapulae)|depressor|scalenus|longus|rectus capitis|pyramidalis|extensor (indicis|digiti|pollicis|digitorum)|abductor|opponens|pectineus|gemellus|obturator|popliteus|anconeus|supinator|subclavius|splenius/],
];
const KINDS = {
  bone: ['Bone', '骨'], cartilage: ['Cartilage', '軟骨'], tooth: ['Tooth', '牙齒'], ligament: ['Ligament, tendon or fascia', '韌帶、肌腱或筋膜'],
  muscle: ['Skeletal muscle', '骨骼肌'],
};

// part: { name, kind }
export function partType(part, lang) {
  const kind = KINDS[part.kind];
  if (!kind) return '';
  const sh = part.kind === 'muscle' ? SHAPES[SHAPE_RULES.find(([, pattern]) => pattern.test(part.name.toLowerCase()))?.[0]] : null;
  const en = sh ? `${kind[0]} · ${sh[0]}` : kind[0];
  if (lang !== 'zh-TW') return en;
  return `${en} (${sh ? `${kind[1]} · ${sh[1]}` : kind[1]})`;
}
