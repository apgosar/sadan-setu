/**
 * English and Marathi for the members' pages and the sign-in page. The English text is the key, so a screen reads
 * naturally and a missing translation shows English, never a code. Office screens are in English only. Client-safe.
 */
export type Lang = 'en' | 'mr'
export const LANG_COOKIE = 'lang'
export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'mr'

const MARATHI = {
  // Sign in
  'Sign in': 'साइन इन करा',
  'Use the mobile number the society has on record for you': 'सोसायटीकडे नोंद असलेला तुमचा मोबाईल नंबर वापरा',
  'WhatsApp code': 'व्हॉट्सअ‍ॅप कोड',
  Password: 'पासवर्ड',
  'Sign-in method': 'साइन इन करण्याची पद्धत',
  'Mobile number': 'मोबाईल नंबर',
  'Send code on WhatsApp': 'व्हॉट्सअ‍ॅपवर कोड पाठवा',
  '6-digit code': '६ अंकी कोड',
  'Use another number': 'दुसरा नंबर वापरा',
  'Mobile number or email': 'मोबाईल नंबर किंवा ई-मेल',
  'If this number is on record, a code is on its way on WhatsApp': 'हा नंबर नोंदीत असेल, तर व्हॉट्सअ‍ॅपवर कोड येत आहे',
  'That code is not right or has expired. Request a new one': 'कोड चुकीचा आहे किंवा त्याची मुदत संपली आहे. नवीन कोड मागवा',
  'Mobile number, email or password is not right': 'मोबाईल नंबर, ई-मेल किंवा पासवर्ड चुकीचा आहे',
  // Menu
  'My society': 'माझी सोसायटी',
  'My account': 'माझे खाते',
  Notices: 'सूचना',
  Complaints: 'तक्रारी',
  // Account
  'You owe': 'देय रक्कम',
  'Paid in advance': 'आगाऊ भरलेली रक्कम',
  'Nothing due': 'काहीही देय नाही',
  'Past the due date': 'मुदत उलटलेली रक्कम',
  'Pay by UPI': 'UPI ने भरा',
  'Open a UPI app': 'UPI अ‍ॅप उघडा',
  due: 'देय',
  'Scan with any UPI app. The payment shows here after the society records it.': 'कोणत्याही UPI अ‍ॅपने स्कॅन करा. सोसायटीने नोंद केल्यावर रक्कम येथे दिसेल.',
  'Paying another way? Give your unit number with the payment.': 'दुसऱ्या पद्धतीने भरत असाल तर सोबत तुमचा सदनिका क्रमांक द्या.',
  'Bank account': 'बँक खाते',
  Bills: 'बिले',
  Payments: 'भरलेल्या रकमा',
  'No bills yet': 'अजून बिले नाहीत',
  'No payments yet': 'अजून रक्कम भरलेली नाही',
  'Pay by': 'भरण्याची शेवटची तारीख',
  Receipt: 'पावती',
  'On record with the society': 'सोसायटीकडील नोंद',
  Members: 'सभासद',
  'Share certificate': 'भाग प्रमाणपत्र',
  'Shares': 'भाग',
  Parking: 'पार्किंग',
  Nominee: 'नामनिर्देशित व्यक्ती',
  'Not on record': 'नोंद नाही',
  'Something wrong? Tell the society': 'काही चुकीचे आहे का? सोसायटीला कळवा',
  'No unit is on record with your mobile number. Ask the society office.': 'तुमच्या मोबाईल नंबरवर कोणत्याही सदनिकेची नोंद नाही. सोसायटी कार्यालयात विचारा.',
  // Notices
  'Notices from the society': 'सोसायटीच्या सूचना',
  'No notices now': 'सध्या सूचना नाहीत',
  'See all': 'सर्व पहा',
  // Complaints
  'Your complaints and requests to the society': 'सोसायटीकडे केलेल्या तुमच्या तक्रारी आणि विनंत्या',
  'New complaint': 'नवीन तक्रार',
  'No complaints yet': 'अजून तक्रारी नाहीत',
  Unit: 'सदनिका',
  'What is it about?': 'कशाबद्दल आहे?',
  'In a few words': 'थोडक्यात',
  'More details': 'अधिक माहिती',
  Send: 'पाठवा',
  Cancel: 'रद्द करा',
  Choose: 'निवडा',
  'Complaint sent': 'तक्रार पाठवली',
  'Message sent': 'संदेश पाठवला',
  Photos: 'फोटो',
  'Add photo': 'फोटो जोडा',
  'Photo added': 'फोटो जोडला',
  Messages: 'संदेश',
  'No reply yet': 'अजून उत्तर नाही',
  'Write a message': 'संदेश लिहा',
  'Not solved': 'सुटलेली नाही',
  Office: 'कार्यालय',
  'Status changed to': 'स्थिती बदलली',
  Raised: 'नोंदवली',
  // Statuses and kinds (labels of lib/status.ts)
  New: 'नवीन',
  'Being worked on': 'काम सुरू आहे',
  Solved: 'सुटली',
  Closed: 'बंद',
  Water: 'पाणी',
  'Leakage or seepage': 'गळती किंवा ओलावा',
  Lift: 'लिफ्ट',
  Electricity: 'वीज',
  Cleaning: 'स्वच्छता',
  Security: 'सुरक्षा',
  'Noise or nuisance': 'आवाज किंवा त्रास',
  'Bill or payment': 'बिल किंवा भरणा',
  'Correction in my details': 'माझ्या माहितीत दुरुस्ती',
  'Something else': 'इतर',
  'Cheque bounced': 'चेक परत आला',
  Reversed: 'रद्द केली',
} as const

export type Phrase = keyof typeof MARATHI
export const tr = (lang: Lang, text: Phrase): string => (lang === 'mr' ? MARATHI[text] : text)
/** For labels that come from data (a status, a kind): in English when there is no translation */
export const trAny = (lang: Lang, text: string): string => (lang === 'mr' && Object.hasOwn(MARATHI, text) ? MARATHI[text as Phrase] : text)
