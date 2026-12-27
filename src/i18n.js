// Secondary-language names for the labels the renderer produces. Labels are built from an English base
// name plus optional parts — "Biceps brachii tendon · left", "Rib 3 (right)", "Proximal phalanx (index finger)" —
// so translation takes the label apart, translates the base, and puts it back together.

const ZH_TW = {
  // Skull and face bones
  'Cranium': '顱骨', 'Parietal bones': '頂骨', 'Frontal bone': '額骨', 'Temporal bone': '顳骨', 'Zygomatic bone': '顴骨', 'Maxilla': '上頜骨',
  'Nasal bones': '鼻骨', 'Mandible': '下頜骨', 'Orbit': '眼眶', 'Nasal aperture': '梨狀孔', 'Teeth': '牙齒',
  // Trunk bones
  'Clavicle': '鎖骨', 'Scapula': '肩胛骨', 'Manubrium': '胸骨柄', 'Body of the sternum': '胸骨體', 'Xiphoid process': '劍突',
  'Sacrum': '薦骨', 'Coccyx': '尾骨', 'Hip bone': '髖骨',
  // Arm and hand bones
  'Humerus': '肱骨', 'Ulna': '尺骨', 'Radius': '橈骨',
  'Scaphoid': '舟狀骨', 'Lunate': '月狀骨', 'Triquetrum': '三角骨', 'Pisiform': '豆狀骨',
  'Trapezium': '大多角骨', 'Trapezoid': '小多角骨', 'Capitate': '頭狀骨', 'Hamate': '鉤狀骨',
  // Leg and foot bones
  'Femur': '股骨', 'Patella': '髕骨', 'Tibia': '脛骨', 'Fibula': '腓骨',
  'Calcaneus': '跟骨', 'Talus': '距骨', 'Navicular': '足舟骨', 'Cuboid': '骰骨',
  'Medial cuneiform': '內側楔骨', 'Intermediate cuneiform': '中間楔骨', 'Lateral cuneiform': '外側楔骨',

  // Face muscles
  'Frontalis': '額肌', 'Corrugator supercilii': '皺眉肌', 'Depressor supercilii': '降眉肌', 'Procerus': '降眉間肌',
  'Orbicularis oculi': '眼輪匝肌', 'Orbicularis oris': '口輪匝肌', 'Nasalis': '鼻肌', 'Depressor septi nasi': '降鼻中隔肌',
  'Levator labii superioris': '提上唇肌', 'Levator labii superioris alaeque nasi': '提上唇鼻翼肌', 'Levator anguli oris': '提口角肌',
  'Zygomaticus major': '顴大肌', 'Zygomaticus minor': '顴小肌', 'Risorius': '笑肌', 'Buccinator': '頰肌',
  'Depressor anguli oris': '降口角肌', 'Depressor labii inferioris': '降下唇肌', 'Mentalis': '頦肌',
  'Masseter': '咬肌', 'Temporalis': '顳肌', 'Platysma': '頸闊肌',
  // Trunk muscles
  'Sternocleidomastoid': '胸鎖乳突肌', 'Trapezius': '斜方肌', 'Trapezius (upper fibres)': '斜方肌上部',
  'Pectoralis major': '胸大肌', 'Serratus anterior': '前鋸肌', 'Rectus abdominis': '腹直肌', 'External oblique': '腹外斜肌',
  'Latissimus dorsi': '背闊肌', 'Erector spinae': '豎脊肌', 'Infraspinatus': '棘下肌',
  // Arm muscles
  'Deltoid': '三角肌', 'Biceps brachii': '肱二頭肌', 'Brachialis': '肱肌', 'Triceps brachii': '肱三頭肌',
  'Brachioradialis': '肱橈肌', 'Anconeus': '肘肌', 'Pronator teres': '旋前圓肌',
  'Flexor carpi radialis': '橈側屈腕肌', 'Palmaris longus': '掌長肌', 'Flexor carpi ulnaris': '尺側屈腕肌',
  'Flexor digitorum superficialis': '屈指淺肌', 'Extensor carpi radialis': '橈側伸腕肌', 'Extensor digitorum': '伸指肌',
  'Extensor carpi ulnaris': '尺側伸腕肌',
  // Hand muscles
  'Abductor pollicis brevis': '外展拇短肌', 'Flexor pollicis brevis': '屈拇短肌', 'Opponens pollicis': '拇對掌肌',
  'Adductor pollicis': '內收拇肌', 'Abductor digiti minimi': '外展小指肌', 'Flexor digiti minimi brevis': '屈小指短肌',
  'Opponens digiti minimi': '小指對掌肌', 'Lumbricals': '蚓狀肌', 'Dorsal interossei': '背側骨間肌', 'Palmar interossei': '掌側骨間肌',
  'Flexor tendons of the fingers': '屈指肌腱', 'Extensor tendons of the fingers': '伸指肌腱',
  // Hip and thigh muscles
  'Gluteus maximus': '臀大肌', 'Gluteus medius': '臀中肌', 'Tensor fasciae latae': '闊筋膜張肌', 'Sartorius': '縫匠肌',
  'Rectus femoris': '股直肌', 'Vastus lateralis': '股外側肌', 'Vastus medialis': '股內側肌', 'Adductors': '內收肌群',
  'Biceps femoris': '股二頭肌', 'Semitendinosus & semimembranosus': '半腱肌與半膜肌',
  // Lower leg muscles
  'Gastrocnemius (medial head)': '腓腸肌內側頭', 'Gastrocnemius (lateral head)': '腓腸肌外側頭', 'Soleus': '比目魚肌',
  'Tibialis anterior': '脛前肌', 'Extensor digitorum longus': '伸趾長肌', 'Fibularis longus': '腓骨長肌',
  // Foot muscles
  'Extensor digitorum brevis': '伸趾短肌', 'Extensor hallucis brevis': '伸拇短肌', 'Dorsal interossei of the foot': '足背側骨間肌',
  'Plantar interossei': '足底骨間肌', 'Adductor hallucis': '內收拇肌(足)', 'Flexor hallucis brevis': '屈拇短肌(足)',
  'Flexor digiti minimi brevis of the foot': '屈小趾短肌', 'Quadratus plantae': '足底方肌', 'Lumbricals of the foot': '足蚓狀肌',
  'Flexor digitorum brevis': '屈趾短肌', 'Abductor hallucis': '外展拇肌(足)', 'Abductor digiti minimi of the foot': '外展小趾肌',

  // Deep muscles
  'Intercostal muscles': '肋間肌', 'Transversus abdominis': '腹橫肌', 'Internal oblique': '腹內斜肌', 'Psoas major': '腰大肌', 'Iliacus': '髂肌',
  'Pectoralis minor': '胸小肌', 'Subclavius': '鎖骨下肌', 'Scalenes': '斜角肌', 'Quadratus lumborum': '腰方肌', 'Rhomboids': '菱形肌',
  'Levator scapulae': '提肩胛肌', 'Splenius capitis': '頭夾肌', 'Supraspinatus': '棘上肌', 'Teres minor': '小圓肌', 'Teres major': '大圓肌',
  'Gluteus minimus': '臀小肌', 'Gracilis': '股薄肌', 'Pectineus': '恥骨肌', 'Vastus intermedius': '股中間肌', 'Piriformis': '梨狀肌',
  'Adductor magnus': '內收大肌', 'Tibialis posterior': '脛後肌', 'Flexor digitorum longus': '屈趾長肌', 'Flexor hallucis longus': '屈拇長肌(足)',
  'Popliteus': '膕肌', 'Fibularis brevis': '腓骨短肌', 'Extensor hallucis longus': '伸拇長肌(足)',
  'Coracobrachialis': '喙肱肌', 'Supinator': '旋後肌', 'Abductor pollicis longus': '外展拇長肌', 'Flexor digitorum profundus': '屈指深肌',
  'Flexor pollicis longus': '屈拇長肌', 'Pronator quadratus': '旋前方肌',

  // Ligaments
  'Anterior longitudinal ligament': '前縱韌帶', 'Supraspinous ligament': '棘上韌帶', 'Acromioclavicular ligament': '肩鎖韌帶',
  'Glenohumeral ligaments': '盂肱韌帶', 'Sacroiliac ligaments': '薦髂韌帶', 'Inguinal ligament': '腹股溝韌帶',
  'Ulnar collateral ligament': '尺側副韌帶', 'Radial collateral ligament': '橈側副韌帶', 'Annular ligament': '環狀韌帶',
  'Interosseous membrane': '骨間膜', 'Flexor retinaculum': '屈肌支持帶', 'Extensor retinaculum': '伸肌支持帶',
  'Collateral ligaments of the fingers': '指關節側副韌帶', 'Iliofemoral ligament': '髂股韌帶',
  'Anterior cruciate ligament': '前十字韌帶', 'Posterior cruciate ligament': '後十字韌帶',
  'Medial collateral ligament': '內側副韌帶', 'Lateral collateral ligament': '外側副韌帶', 'Patellar ligament': '髕韌帶',
  'Deltoid ligament': '三角韌帶', 'Lateral ankle ligaments': '踝外側韌帶', 'Plantar aponeurosis': '足底腱膜',
};

const ZH_SIDE = { left: '左', right: '右' };
const ZH_SEGMENT = { Proximal: '近節', Middle: '中節', Distal: '遠節' };
const ZH_DIGIT = {
  'thumb': ['拇指', '指骨'], 'index finger': ['食指', '指骨'], 'middle finger': ['中指', '指骨'], 'ring finger': ['無名指', '指骨'], 'little finger': ['小指', '指骨'],
  'big toe': ['大腳趾', '趾骨'], 'second toe': ['第二趾', '趾骨'], 'third toe': ['第三趾', '趾骨'], 'fourth toe': ['第四趾', '趾骨'], 'little toe': ['小趾', '趾骨'],
};
const ZH_ROMAN = { I: '一', II: '二', III: '三', IV: '四', V: '五' };
const ZH_NUMBER = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const ZH_SPINE = { C: '頸椎', T: '胸椎', L: '腰椎' };

function zhBase(name) {
  if (ZH_TW[name]) return ZH_TW[name];
  let m;
  if ((m = name.match(/^Rib (\d+)$/))) return `第${ZH_NUMBER[m[1]]}肋骨`;
  if ((m = name.match(/^([CTL])(\d+) vertebra$/))) return `第${ZH_NUMBER[m[2]]}${ZH_SPINE[m[1]]}`;
  if ((m = name.match(/^(Proximal|Middle|Distal) phalanx \((.+)\)$/)) && ZH_DIGIT[m[2]]) return `${ZH_DIGIT[m[2]][0]}${ZH_SEGMENT[m[1]]}${ZH_DIGIT[m[2]][1]}`;
  if ((m = name.match(/^Metacarpal ([IV]+)/))) return `第${ZH_ROMAN[m[1]]}掌骨`;
  if ((m = name.match(/^Metatarsal ([IV]+)$/))) return `第${ZH_ROMAN[m[1]]}蹠骨`;
  return null;
}

function toZhTW(label) {
  let name = label;
  let side = '';
  let m;
  if ((m = name.match(/^(.*) · (left|right)$/))) [, name, side] = m;
  let tendon = false;
  // "X tendon", "X tendon (left)" or "X tendon (medial head)"
  if ((m = name.match(/^(.*) tendon( \([^)]*\))?$/))) {
    tendon = true;
    name = m[1] + (m[2] ?? '');
  }
  if ((m = name.match(/^(.*) \((left|right)\)$/))) [, name, side] = m;
  const base = zhBase(name);
  return base ? `${ZH_SIDE[side] ?? ''}${base}${tendon ? '肌腱' : ''}` : null;
}

export const LANGUAGES = { 'zh-TW': { name: '繁體中文', translate: toZhTW } };

// The secondary language to start with: the first browser language we have names for, or none
export function detectLanguage() {
  for (const tag of navigator.languages ?? [navigator.language]) {
    if (/^zh\b/i.test(tag)) return 'zh-TW';
  }
  return '';
}

// "English name (secondary name)", or just the English name when there is no translation
export function withSecondary(label, lang) {
  const other = LANGUAGES[lang]?.translate(label);
  return other ? `${label} (${other})` : label;
}

// ---------- Part types ----------
// Every muscle drawn here is skeletal (striated, voluntary) muscle; there is no smooth or cardiac muscle
// in this model. What differs is how the fibres are arranged, which is what the second word describes.

const SHAPES = {
  circular: ['circular (sphincter)', '環狀肌(括約肌)'],
  convergent: ['convergent (fan-shaped)', '扇形肌(匯聚型)'],
  fusiform: ['fusiform (spindle)', '梭形肌'],
  strap: ['parallel (strap)', '帶狀肌(平行型)'],
  sheet: ['flat sheet', '扁肌(片狀)'],
  quadrate: ['quadrate', '方肌'],
  pennate: ['pennate', '羽狀肌'],
  unipennate: ['unipennate', '半羽狀肌'],
  bipennate: ['bipennate', '羽狀肌(雙羽)'],
  multipennate: ['multipennate', '多羽狀肌'],
};

const SHAPE_OF = {};
const shape = (key, names) => names.forEach((n) => (SHAPE_OF[n] = key));
shape('circular', ['Orbicularis oculi', 'Orbicularis oris']);
shape('convergent', ['Pectoralis minor', 'Iliacus', 'Gluteus minimus', 'Adductor magnus', 'Supraspinatus', 'Piriformis', 'Pectoralis major', 'Latissimus dorsi', 'Temporalis', 'Trapezius', 'Trapezius (upper fibres)', 'Gluteus medius',
  'Infraspinatus', 'Serratus anterior', 'Anconeus', 'Adductors', 'Adductor pollicis', 'Adductor hallucis']);
shape('fusiform', ['Psoas major', 'Coracobrachialis', 'Teres major', 'Teres minor', 'Biceps brachii', 'Brachialis', 'Brachioradialis', 'Pronator teres', 'Flexor carpi radialis', 'Palmaris longus',
  'Extensor carpi radialis', 'Biceps femoris', 'Semitendinosus & semimembranosus', 'Tensor fasciae latae', 'Lumbricals', 'Lumbricals of the foot',
  'Abductor pollicis brevis', 'Flexor pollicis brevis', 'Abductor digiti minimi', 'Flexor digiti minimi brevis', 'Abductor hallucis',
  'Abductor digiti minimi of the foot', 'Flexor hallucis brevis', 'Flexor digiti minimi brevis of the foot', 'Flexor digitorum brevis',
  'Extensor digitorum brevis', 'Extensor hallucis brevis']);
shape('strap', ['Gracilis', 'Pectineus', 'Subclavius', 'Scalenes', 'Levator scapulae', 'Splenius capitis', 'Supinator', 'Sartorius', 'Rectus abdominis', 'Sternocleidomastoid', 'Erector spinae', 'Zygomaticus major', 'Zygomaticus minor', 'Risorius',
  'Levator labii superioris', 'Levator labii superioris alaeque nasi', 'Levator anguli oris', 'Depressor septi nasi', 'Corrugator supercilii',
  'Depressor supercilii', 'Procerus', 'Mentalis']);
shape('sheet', ['Internal oblique', 'Transversus abdominis', 'Intercostal muscles', 'External oblique', 'Platysma', 'Frontalis', 'Buccinator', 'Nasalis', 'Depressor anguli oris', 'Depressor labii inferioris']);
shape('quadrate', ['Quadratus plantae', 'Opponens pollicis', 'Opponens digiti minimi', 'Pronator quadratus', 'Quadratus lumborum', 'Rhomboids']);
shape('multipennate', ['Deltoid', 'Soleus', 'Masseter']);
shape('bipennate', ['Rectus femoris', 'Dorsal interossei', 'Dorsal interossei of the foot']);
shape('unipennate', ['Flexor pollicis longus', 'Extensor hallucis longus', 'Flexor digitorum longus', 'Abductor pollicis longus', 'Extensor digitorum longus', 'Flexor carpi ulnaris', 'Palmar interossei', 'Plantar interossei', 'Vastus lateralis', 'Vastus medialis']);
shape('pennate', ['Vastus intermedius', 'Tibialis posterior', 'Flexor hallucis longus', 'Flexor digitorum profundus', 'Fibularis brevis', 'Popliteus', 'Triceps brachii', 'Gluteus maximus', 'Gastrocnemius (medial head)', 'Gastrocnemius (lateral head)', 'Tibialis anterior',
  'Fibularis longus', 'Flexor digitorum superficialis', 'Extensor digitorum', 'Extensor carpi ulnaris']);

const KINDS = { bone: ['Bone', '骨'], ligament: ['Ligament', '韌帶'], tendon: ['Tendon', '肌腱'], muscle: ['Skeletal muscle', '骨骼肌'] };

// One line describing what a part is, e.g. "Skeletal muscle · fusiform (spindle)", with the secondary language after it
export function partType(part, lang) {
  const kind = KINDS[part.kind];
  if (!kind) return '';
  const sh = part.kind === 'muscle' ? SHAPES[SHAPE_OF[part.name.replace(/ \((left|right)\)$/, '')]] : null;
  const en = sh ? `${kind[0]} · ${sh[0]}` : kind[0];
  if (lang !== 'zh-TW') return en;
  return `${en} (${sh ? `${kind[1]} · ${sh[1]}` : kind[1]})`;
}
