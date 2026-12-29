// Second-language names for the parts (shown in brackets after the English name) and the part-type line
// of the tooltip. The English names are the anatomical atlas's own, e.g. "Long head of biceps femoris · left".

// Traditional Chinese (Taiwan) and, further down, Japanese. Whole names first; composite names are
// assembled by the rules below.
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


// Japanese, by the same keys. Written from memory of the standard terms, and only a fallback: the model
// carries the atlas's own Japanese name for every part (see `officialName` below).
const JA = {
  // Skull and face
  'frontal bone': '前頭骨', 'parietal bone': '頭頂骨', 'occipital bone': '後頭骨', 'temporal bone': '側頭骨', 'sphenoid bone': '蝶形骨',
  ethmoid: '篩骨', maxilla: '上顎骨', mandible: '下顎骨', 'zygomatic bone': '頬骨', 'nasal bone': '鼻骨', 'lacrimal bone': '涙骨',
  'palatine bone': '口蓋骨', vomer: '鋤骨', 'inferior nasal concha': '下鼻甲介', 'hyoid bone': '舌骨', 'thyroid cartilage': '甲状軟骨',
  'set of nasal cartilages': '鼻軟骨',
  // Trunk
  atlas: '環椎 (第1頸椎)', axis: '軸椎 (第2頸椎)', sacrum: '仙骨', 'hip bone': '寛骨', manubrium: '胸骨柄', 'body of sternum': '胸骨体',
  'xiphoid process': '剣状突起', clavicle: '鎖骨', scapula: '肩甲骨', 'costal cartilage': '肋軟骨',
  // Limbs
  humerus: '上腕骨', radius: '橈骨', ulna: '尺骨', scaphoid: '舟状骨', lunate: '月状骨', triquetral: '三角骨', pisiform: '豆状骨',
  trapezium: '大菱形骨', trapezoid: '小菱形骨', capitate: '有頭骨', hamate: '有鈎骨',
  femur: '大腿骨', patella: '膝蓋骨', tibia: '脛骨', fibula: '腓骨', talus: '距骨', calcaneus: '踵骨', 'navicular bone of foot': '足の舟状骨',
  'cuboid bone': '立方骨', 'medial cuneiform bone': '内側楔状骨', 'intermediate cuneiform bone': '中間楔状骨', 'lateral cuneiform bone': '外側楔状骨',
  'sesamoid bone of foot': '足の種子骨',
  // Ligaments, tendons, membranes
  'calcaneal tendon': '踵骨腱 (アキレス腱)', 'inguinal ligament': '鼡径靱帯', 'long plantar ligament': '長足底靱帯',
  'intermediate tendon': '中間腱', 'linea alba': '白線', 'iliotibial tract': '腸脛靱帯', 'aponeurosis of epicranius': '帽状腱膜',
  'flexor retinaculum of wrist': '屈筋支帯', 'interosseous membrane of forearm': '前腕骨間膜', 'interosseous membrane of leg': '下腿骨間膜',
  'tendinous arch of levator ani': '肛門挙筋腱弓',
  // Face and jaw muscles
  frontalis: '前頭筋', occipitalis: '後頭筋', temporoparietalis: '側頭頭頂筋', 'orbicularis oculi': '眼輪筋', 'orbicularis oris': '口輪筋',
  'corrugator supercilii': '皺眉筋', procerus: '鼻根筋', nasalis: '鼻筋', 'depressor septi nasi': '鼻中隔下制筋',
  'levator labii superioris': '上唇挙筋', 'levator labii superioris alaeque nasi': '上唇鼻翼挙筋', 'levator anguli oris': '口角挙筋',
  'zygomaticus major': '大頬骨筋', 'zygomaticus minor': '小頬骨筋', risorius: '笑筋', buccinator: '頬筋', 'depressor anguli oris': '口角下制筋',
  'depressor labii inferioris': '下唇下制筋', mentalis: 'オトガイ筋', platysma: '広頚筋', masseter: '咬筋', temporalis: '側頭筋',
  'medial pterygoid': '内側翼突筋', 'lateral pterygoid': '外側翼突筋',
  // Neck
  sternocleidomastoid: '胸鎖乳突筋', digastric: '顎二腹筋', mylohyoid: '顎舌骨筋', geniohyoid: 'オトガイ舌骨筋', stylohyoid: '茎突舌骨筋',
  omohyoid: '肩甲舌骨筋', sternohyoid: '胸骨舌骨筋', sternothyroid: '胸骨甲状筋', thyrohyoid: '甲状舌骨筋',
  'scalenus anterior': '前斜角筋', 'scalenus medius': '中斜角筋', 'scalenus posterior': '後斜角筋', 'longus colli': '頚長筋',
  'longus capitis': '頭長筋', 'rectus capitis anterior': '前頭直筋', 'rectus capitis lateralis': '外側頭直筋',
  'rectus capitis posterior major': '大後頭直筋', 'rectus capitis posterior minor': '小後頭直筋',
  'obliquus capitis inferior': '下頭斜筋', 'obliquus capitis superior': '上頭斜筋',
  // Back
  trapezius: '僧帽筋', 'latissimus dorsi': '広背筋', 'levator scapulae': '肩甲挙筋', 'rhomboid major': '大菱形筋', 'rhomboid minor': '小菱形筋',
  'serratus posterior inferior': '下後鋸筋', 'serratus posterior superior': '上後鋸筋', 'splenius capitis': '頭板状筋', 'splenius cervicis': '頚板状筋',
  'iliocostalis cervicis': '頚腸肋筋', 'iliocostalis lumborum': '腰腸肋筋', 'iliocostalis thoracis': '胸腸肋筋',
  'longissimus capitis': '頭最長筋', 'longissimus cervicis': '頚最長筋', 'longissimus thoracis': '胸最長筋',
  'spinalis cervicis': '頚棘筋', 'spinalis thoracis': '胸棘筋', 'semispinalis capitis': '頭半棘筋', 'semispinalis cervicis': '頚半棘筋',
  'semispinalis thoracis': '胸半棘筋', multifidus: '多裂筋', 'cervical rotator': '頚回旋筋', 'thoracic rotator': '胸回旋筋', 'lumbar rotator': '腰回旋筋',
  'anterior cervical intertransversarii': '頚前横突間筋', 'posterior cervical intertransversarii': '頚後横突間筋',
  'lateral lumbar intertransversarius muscles': '腰外側横突間筋', 'medial lumbar intertransversarius muscles': '腰内側横突間筋',
  'interspinales cervicis': '頚棘間筋', 'interspinales lumborum': '腰棘間筋', 'interspinales thoracis': '胸棘間筋',
  'levatores costarum breves': '短肋骨挙筋', 'levatores costarum longi': '長肋骨挙筋', 'quadratus lumborum': '腰方形筋',
  // Chest and abdomen
  'pectoralis major': '大胸筋', 'pectoralis minor': '小胸筋', subclavius: '鎖骨下筋', 'serratus anterior': '前鋸筋',
  'external intercostal muscle': '外肋間筋', 'internal intercostal muscle': '内肋間筋', 'innermost intercostal muscle': '最内肋間筋',
  'transversus thoracis': '胸横筋', diaphragm: '横隔膜', 'rectus abdominis': '腹直筋', 'external oblique': '外腹斜筋', 'internal oblique': '内腹斜筋',
  'transversus abdominis': '腹横筋', pyramidalis: '錐体筋',
  // Pelvic floor
  coccygeus: '尾骨筋', iliococcygeus: '腸骨尾骨筋', pubococcygeus: '恥骨尾骨筋', puborectalis: '恥骨直腸筋', 'external anal sphincter': '外肛門括約筋',
  // Shoulder and arm
  deltoid: '三角筋', supraspinatus: '棘上筋', 'infraspinatus muscle': '棘下筋', 'teres major': '大円筋', 'teres minor': '小円筋', subscapularis: '肩甲下筋',
  'biceps brachii': '上腕二頭筋', 'triceps brachii': '上腕三頭筋', brachialis: '上腕筋', coracobrachialis: '烏口腕筋', anconeus: '肘筋',
  brachioradialis: '腕橈骨筋', 'pronator teres': '円回内筋', 'pronator quadratus': '方形回内筋', supinator: '回外筋',
  'flexor carpi radialis': '橈側手根屈筋', 'flexor carpi ulnaris': '尺側手根屈筋', 'palmaris longus': '長掌筋',
  'flexor digitorum superficialis': '浅指屈筋', 'flexor digitorum profundus': '深指屈筋', 'flexor pollicis longus': '長母指屈筋',
  'extensor carpi radialis longus': '長橈側手根伸筋', 'extensor carpi radialis brevis': '短橈側手根伸筋', 'extensor carpi ulnaris': '尺側手根伸筋',
  'extensor digitorum': '指伸筋 (総指伸筋)', 'extensor digiti minimi': '小指伸筋', 'extensor indicis': '示指伸筋',
  'extensor pollicis longus': '長母指伸筋', 'extensor pollicis brevis': '短母指伸筋', 'abductor pollicis longus': '長母指外転筋',
  // Hand
  'abductor pollicis brevis': '短母指外転筋', 'flexor pollicis brevis': '短母指屈筋', 'opponens pollicis': '母指対立筋', 'adductor pollicis': '母指内転筋',
  'abductor digiti minimi of hand': '手の小指外転筋', 'flexor digiti minimi brevis of hand': '手の短小指屈筋', 'opponens digiti minimi of hand': '小指対立筋',
  'lumbricals of hand': '手の虫様筋', 'dorsal interossei of hand': '手の背側骨間筋', 'palmar interossei of hand': '掌側骨間筋',
  // Hip and thigh
  'gluteus maximus': '大殿筋', 'gluteus medius': '中殿筋', 'gluteus minimus': '小殿筋', 'tensor fasciae latae': '大腿筋膜張筋', piriformis: '梨状筋',
  'gemellus superior': '上双子筋', 'gemellus inferior': '下双子筋', 'obturator internus': '内閉鎖筋', 'obturator externus': '外閉鎖筋',
  'quadratus femoris': '大腿方形筋', iliacus: '腸骨筋', 'psoas major': '大腰筋', sartorius: '縫工筋', 'rectus femoris': '大腿直筋',
  'vastus lateralis': '外側広筋', 'vastus medialis': '内側広筋', 'vastus intermedius': '中間広筋', pectineus: '恥骨筋',
  'adductor longus': '長内転筋', 'adductor brevis': '短内転筋', 'adductor magnus': '大内転筋', 'adductor minimus': '小内転筋', gracilis: '薄筋',
  'biceps femoris': '大腿二頭筋', semitendinosus: '半腱様筋', semimembranosus: '半膜様筋',
  // Leg and foot
  gastrocnemius: '腓腹筋', soleus: 'ヒラメ筋', plantaris: '足底筋', popliteus: '膝窩筋', 'tibialis anterior': '前脛骨筋', 'tibialis posterior': '後脛骨筋',
  'extensor digitorum longus': '長趾伸筋', 'extensor hallucis longus': '長母趾伸筋', 'fibularis longus': '長腓骨筋', 'fibularis brevis': '短腓骨筋',
  'fibularis tertius': '第三腓骨筋', 'flexor digitorum longus': '長趾屈筋', 'flexor hallucis longus': '長母趾屈筋',
  'extensor digitorum brevis': '短趾伸筋', 'extensor hallucis brevis': '短母趾伸筋', 'abductor hallucis': '母趾外転筋', 'adductor hallucis': '母趾内転筋',
  'flexor hallucis brevis': '短母趾屈筋', 'flexor digitorum brevis': '短趾屈筋', 'flexor accessorius': '足底方形筋',
  'abductor digiti minimi of foot': '足の小趾外転筋', 'flexor digiti minimi brevis of foot': '足の短小趾屈筋', 'opponens digiti minimi of foot': '小趾対立筋',
  'dorsal interossei of foot': '足の背側骨間筋',
};

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const ORDINAL = ORDINALS.join('|');
const HAN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

// What each language needs beyond its whole names: the words composite names are made of, and how they
// are put together. `nth` takes an English ordinal.
const TABLES = {
  'zh-TW': {
    names: ZH,
    nth: (word) => `第${HAN[ORDINALS.indexOf(word)]}`,
    head: {
      long: '長頭', short: '短頭', lateral: '外側頭', medial: '內側頭', deep: '深頭', superficial: '淺頭', oblique: '斜頭', transverse: '橫頭',
      humeral: '肱骨頭', ulnar: '尺骨頭', radial: '橈骨頭', humeroulnar: '肱尺頭', upper: '上頭', lower: '下頭',
    },
    part: {
      abdominal: '腹部', clavicular: '鎖骨部', sternocostal: '胸肋部', acromial: '肩峰部', spinal: '肩胛棘部', ascending: '升部 (下束)',
      descending: '降部 (上束)', transverse: '橫部 (中束)', deep: '深部', superficial: '淺部', orbital: '眶部', palpebral: '瞼部',
      'inferior oblique': '下斜部', 'superior oblique': '上斜部', 'vertical intermediate': '垂直部',
    },
    digit: {
      thumb: '拇指', 'index finger': '食指', 'middle finger': '中指', 'ring finger': '無名指', 'little finger': '小指',
      'big toe': '大腳趾', 'second toe': '第二趾', 'third toe': '第三趾', 'fourth toe': '第四趾', 'little toe': '小趾',
    },
    tooth: { 'central incisor': '正中門齒', 'lateral incisor': '側門齒', canine: '犬齒', 'first premolar': '第一小臼齒', 'second premolar': '第二小臼齒', 'first molar': '第一大臼齒', 'second molar': '第二大臼齒' },
    spine: { cervical: '頸椎', thoracic: '胸椎', lumbar: '腰椎' },
    level: { proximal: '近節', middle: '中節', distal: '遠節' },
    words: { disc: '下方椎間盤', rib: '肋骨', costal: '肋軟骨', metacarpal: '掌骨', metatarsal: '蹠骨', fingerBone: '指骨', toeBone: '趾骨', upper: '上顎', lower: '下顎', front: '前腹', back: '後腹', left: '左', right: '右' },
    lumbricalOfFoot: (nth) => `足${nth}蚓狀肌`,
    plantarInterosseous: (nth) => `${nth}蹠側骨間肌`,
  },
  ja: {
    names: JA,
    nth: (word) => `第${ORDINALS.indexOf(word) + 1}`,
    head: {
      long: '長頭', short: '短頭', lateral: '外側頭', medial: '内側頭', deep: '深頭', superficial: '浅頭', oblique: '斜頭', transverse: '横頭',
      humeral: '上腕頭', ulnar: '尺骨頭', radial: '橈骨頭', humeroulnar: '上腕尺骨頭', upper: '上頭', lower: '下頭',
    },
    part: {
      abdominal: '腹部', clavicular: '鎖骨部', sternocostal: '胸肋部', acromial: '肩峰部', spinal: '肩甲棘部', ascending: '上行部 (下部)',
      descending: '下行部 (上部)', transverse: '横行部 (中部)', deep: '深部', superficial: '浅部', orbital: '眼窩部', palpebral: '眼瞼部',
      'inferior oblique': '下斜部', 'superior oblique': '上斜部', 'vertical intermediate': '垂直部',
    },
    digit: {
      thumb: '母指', 'index finger': '示指', 'middle finger': '中指', 'ring finger': '環指', 'little finger': '小指',
      'big toe': '母趾', 'second toe': '第2趾', 'third toe': '第3趾', 'fourth toe': '第4趾', 'little toe': '小趾',
    },
    tooth: { 'central incisor': '中切歯', 'lateral incisor': '側切歯', canine: '犬歯', 'first premolar': '第一小臼歯', 'second premolar': '第二小臼歯', 'first molar': '第一大臼歯', 'second molar': '第二大臼歯' },
    spine: { cervical: '頸椎', thoracic: '胸椎', lumbar: '腰椎' },
    level: { proximal: '基節', middle: '中節', distal: '末節' },
    words: { disc: '下の椎間円板', rib: '肋骨', costal: '肋軟骨', metacarpal: '中手骨', metatarsal: '中足骨', fingerBone: '骨', toeBone: '骨', upper: '上顎', lower: '下顎', front: '前腹', back: '後腹', left: '左', right: '右' },
    lumbricalOfFoot: (nth) => `足の${nth}虫様筋`,
    plantarInterosseous: (nth) => `${nth}底側骨間筋`,
  },
};

// name: lower case, without its side
function named(name, T) {
  if (T.names[name]) return T.names[name];
  const again = (other) => named(other, T);
  let m;
  if ((m = name.match(/^set of (.+)$/))) return again(m[1]);
  if ((m = name.match(/^intervertebral dis[ck] of (.+)$/))) return again(m[1]) && `${again(m[1]).replace(/ \(.+\)$/, '')}${T.words.disc}`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) (cervical|thoracic|lumbar) vertebra$`)))) return `${T.nth(m[1])}${T.spine[m[2]]}`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) rib$`)))) return `${T.nth(m[1])}${T.words.rib}`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) costal cartilage$`)))) return `${T.nth(m[1])}${T.words.costal}`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) (metacarpal|metatarsal) bone$`)))) return `${T.nth(m[1])}${T.words[m[2]]}`;
  if ((m = name.match(new RegExp(`^(${ORDINAL}) lumbrical of foot$`)))) return T.lumbricalOfFoot(T.nth(m[1]));
  if ((m = name.match(new RegExp(`^(${ORDINAL}) plantar interosseous of foot$`)))) return T.plantarInterosseous(T.nth(m[1]));
  if ((m = name.match(/^(proximal|middle|distal) phalanx of (.+)$/)) && T.digit[m[2]]) return `${T.digit[m[2]]}${T.level[m[1]]}${/toe/.test(m[2]) ? T.words.toeBone : T.words.fingerBone}`;
  if ((m = name.match(/^(upper|lower) (?:(.+) )?secondary (.+) tooth$/))) {
    const tooth = T.tooth[`${m[2] ?? ''} ${m[3]}`.trim()];
    return tooth && `${T.words[m[1]]}${tooth}`;
  }
  if ((m = name.match(/^(.+) head of (.+)$/)) && T.head[m[1]] && again(m[2])) return `${again(m[2])}${T.head[m[1]]}`;
  if ((m = name.match(/^(.+) part of (.+)$/)) && T.part[m[1]] && again(m[2])) return `${again(m[2])}${T.part[m[1]]}`;
  if ((m = name.match(/^(anterior|posterior) belly of (.+)$/)) && again(m[2])) return `${again(m[2])}${m[1] === 'anterior' ? T.words.front : T.words.back}`;
  return null;
}

// label: "Name" or "Name · left"
const translator = (T) => (label) => {
  const [name, side] = label.split(' · ');
  const base = named(name.toLowerCase(), T);
  if (!base) return null;
  return side ? `${T.words[side]}${base}` : base;
};

// The atlas's own names where the model carries them (BodyParts3D has Japanese), by label; the tables
// above are then only for a part it does not name
const OFFICIAL = { ja: new Map() };
export function officialName(lang, label, name) {
  if (name) OFFICIAL[lang]?.set(label, name);
}
const jaByTable = translator(TABLES.ja);

export const LANGUAGES = {
  'zh-TW': { name: '繁體中文', translate: translator(TABLES['zh-TW']) },
  ja: { name: '日本語', translate: (label) => OFFICIAL.ja.get(label) ?? jaByTable(label) },
};

// The secondary language to offer by default: the browser's first preferred language that is not English
// The words on the layer and region menus, which name what the hover names belong to
const MENU_WORDS = {
  'zh-TW': {
    Video: '影像', Bones: '骨骼', Cartilage: '軟骨', Muscles: '肌肉', 'Ligaments & tendons': '韌帶與肌腱', Landmarks: '特徵點',
    'Arms & hands': '手臂與手', Torso: '軀幹', 'Legs & feet': '腿與腳', Face: '臉',
    contracted: '收縮', stretched: '伸展',
  },
  ja: {
    Video: '映像', Bones: '骨', Cartilage: '軟骨', Muscles: '筋肉', 'Ligaments & tendons': '靱帯と腱', Landmarks: 'ランドマーク',
    'Arms & hands': '腕と手', Torso: '体幹', 'Legs & feet': '脚と足', Face: '顔',
    contracted: '収縮', stretched: '伸展',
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
    if (/^ja\b/i.test(tag)) return 'ja';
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
  circular: ['circular (sphincter)', '環狀肌(括約肌)', '輪状筋 (括約筋)'],
  convergent: ['convergent (fan-shaped)', '扇形肌(匯聚肌)', '収束筋 (扇状筋)'],
  fusiform: ['fusiform (spindle)', '梭狀肌', '紡錘状筋'],
  strap: ['parallel (strap)', '帶狀肌(平行肌)', '平行筋 (帯状筋)'],
  sheet: ['flat sheet', '闊肌(扁肌)', '板状筋'],
  quadrate: ['quadrate', '方形肌', '方形筋'],
  unipennate: ['unipennate', '單羽狀肌', '半羽状筋'],
  bipennate: ['bipennate', '雙羽狀肌', '羽状筋'],
  multipennate: ['multipennate', '多羽狀肌', '多羽状筋'],
  dome: ['dome', '穹頂狀', 'ドーム状'],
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
  bone: ['Bone', '骨', '骨'], cartilage: ['Cartilage', '軟骨', '軟骨'], tooth: ['Tooth', '牙齒', '歯'], ligament: ['Ligament, tendon or fascia', '韌帶、肌腱或筋膜', '靱帯・腱・筋膜'],
  muscle: ['Skeletal muscle', '骨骼肌', '骨格筋'],
};

// part: { name, kind }
export function partType(part, lang) {
  const kind = KINDS[part.kind];
  if (!kind) return '';
  const sh = part.kind === 'muscle' ? SHAPES[SHAPE_RULES.find(([, pattern]) => pattern.test(part.name.toLowerCase()))?.[0]] : null;
  const en = sh ? `${kind[0]} · ${sh[0]}` : kind[0];
  const n = { 'zh-TW': 1, ja: 2 }[lang];
  if (!n) return en;
  return `${en} (${sh ? `${kind[n]} · ${sh[n]}` : kind[n]})`;
}
