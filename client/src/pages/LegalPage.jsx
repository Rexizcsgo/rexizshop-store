import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  FileText,
  RefreshCcw,
  Lock,
  ExternalLink,
  ArrowLeft,
  AlertTriangle,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import AuthModal from '../components/AuthModal.jsx';
import { api, getUserToken, setUserToken } from '../api.js';

const TABS = [
  { id: 'tos', label: 'ข้อกำหนดการใช้บริการ (ToS)', to: '/tos', icon: FileText },
  { id: 'privacy', label: 'นโยบายความเป็นส่วนตัว (PDPA)', to: '/privacy', icon: Lock },
  { id: 'refund', label: 'นโยบายการคืนสินค้าและคืนเงิน', to: '/refund', icon: RefreshCcw },
];

export default function LegalPage({ section = 'tos' }) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState(null);
  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    api.getPublicSettings().then(setSettings).catch(() => {});
    if (getUserToken()) {
      api
        .userMe()
        .then((d) => setUser(d.user || null))
        .catch(() => setUser(null));
    }
  }, [section]);

  useEffect(() => {
    const shop = settings?.shop_name || 'REXIZSHOP';
    if (section === 'privacy') {
      document.title = `นโยบายความเป็นส่วนตัว (PDPA) | ${shop}`;
    } else if (section === 'refund') {
      document.title = `นโยบายการคืนสินค้าและคืนเงิน | ${shop}`;
    } else {
      document.title = `ข้อกำหนดและเงื่อนไขการใช้บริการ (ToS) | ${shop}`;
    }
  }, [section, settings?.shop_name]);

  const shopName = settings?.shop_name || 'REXIZSHOP';
  const fbUrl = settings?.contact_facebook_url || '';
  const fanpageUrl = settings?.contact_fanpage_url || '';
  const discordUrl = settings?.contact_discord_url || '';

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      <Navbar
        shopName={shopName}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogoutUser={() => {
          setUserToken('');
          setUser(null);
        }}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-700 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับหน้าแรก
          </button>
          <span className="text-[11px] text-slate-500">
            อัปเดตล่าสุด: ธันวาคม 2569 • {shopName} (rexiz.net)
          </span>
        </div>

        {/* Section Tabs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <Link
                key={t.id}
                to={t.to}
                className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-bold transition ${
                  active
                    ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200 shadow-lg shadow-cyan-500/10'
                    : 'border-slate-800 bg-[#0d1424] text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span className="truncate">{t.label}</span>
              </Link>
            );
          })}
        </div>

        {/* ==================== 1. TERMS OF SERVICE ==================== */}
        {section === 'tos' && (
          <article className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5 sm:p-8 space-y-6 text-xs sm:text-sm leading-relaxed text-slate-300">
            <header className="border-b border-slate-800 pb-4 space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Terms of Service
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                ข้อกำหนดและเงื่อนไขการใช้บริการ ({shopName})
              </h1>
              <p className="text-slate-400">
                การใช้งานเว็บไซต์ <strong>rexiz.net</strong> (&quot;เว็บไซต์&quot;) รวมถึงการสมัครสมาชิก การเติมพอยต์ และการสั่งซื้อสินค้าดิจิทัลจากทางร้าน <strong>{shopName}</strong> (&quot;ร้านค้า&quot;, &quot;เรา&quot;) ถือว่าผู้ใช้บริการ (&quot;ลูกค้า&quot;, &quot;ท่าน&quot;) ได้อ่าน เข้าใจ และตกลงยอมรับข้อกำหนดและเงื่อนไขทั้งหมดดังต่อไปนี้
              </p>
            </header>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">1. ขอบเขตการให้บริการ</h2>
              <p>
                {shopName} ให้บริการจำหน่ายสินค้าและบริการดิจิทัลเกี่ยวกับเกม ได้แก่ ไอดีเกม Golden Spatula, ไอดีเกม Teamfight Tactics (TFT Mythic Chibi), ไอดีเกม Roblox แมพต่างๆ, บริการเติม Robux (แบบ Group และ R+) และบริการกดเกมพาส รวมถึงบริการผ่อนชำระไอดีตามสัญญาออนไลน์ที่ตกลงร่วมกัน
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">2. ระบบบัญชีสมาชิกและพอยต์ (Point)</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>พอยต์ (Point)</strong> ในเว็บไซต์ {shopName} เป็นเครดิตสำหรับใช้แลกซื้อสินค้าดิจิทัลภายในเว็บไซต์ <strong>rexiz.net</strong> เท่านั้น <strong>ไม่ใช่เงินฝาก ไม่ใช่เงินอิเล็กทรอนิกส์ (e-Money) และไม่สามารถแลกเปลี่ยน ถอน โอนออก หรือขอคืนเป็นเงินสดได้ทุกกรณี</strong>
                </li>
                <li>
                  ผู้ใช้บริการมีหน้าที่เก็บรักษาชื่อผู้ใช้และรหัสผ่านของตนเองเป็นความลับ และควรผูกอีเมลที่ใช้งานได้จริงเพื่อใช้รับรหัส OTP สำหรับกู้คืนรหัสผ่าน
                </li>
                <li>
                  ห้ามใช้บอท สคริปต์ การโจมตีระบบ หรือการอัปโหลดสลิปปลอม / สลิปซ้ำ / สลิปที่ถูกแก้ไข หากตรวจพบทางร้านขอสงวนสิทธิ์ระงับบัญชีถาวรโดยไม่คืนพอยต์คงเหลือ และดำเนินการตามกฎหมายที่เกี่ยวข้อง
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">3. การส่งมอบสินค้าดิจิทัลและความรับผิดชอบหลังการซื้อ</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  สำหรับสินค้าจัดส่งอัตโนมัติ (เช่น ไอดี TFT) ระบบจะส่งข้อมูล <code className="text-cyan-300">id:password:reward</code> เข้าสู่หน้า <strong>ประวัติการสั่งซื้อ</strong> ทันทีหลังหักพอยต์สำเร็จ
                </li>
                <li>
                  เมื่อลูกค้าได้รับข้อมูลไอดีแล้ว <strong>ลูกค้าต้องตรวจสอบของในไอดี เปลี่ยนรหัสผ่าน และผูกอีเมล/ข้อมูลความปลอดภัยของตนเองทันที</strong> ทางร้านจะไม่รับผิดชอบหากเกิดความเสียหายจากการไม่เปลี่ยนรหัสผ่าน การแบ่งปันไอดีให้ผู้อื่น หรือการละเมิดกฎของผู้ให้บริการเกมภายหลังส่งมอบ
                </li>
                <li>
                  สำหรับบริการเติม Robux แบบ Group ลูกค้าต้องเข้ากลุ่มตามเงื่อนไขระยะเวลา (เช่น ครบ 14 วัน) และสำหรับแบบ R+ บัญชีต้องมีอายุ 16+ และไม่ติด Receiver Limit ตามที่ระบุในหน้าบริการ
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">4. การผ่อนชำระไอดี (สัญญาผ่อนออนไลน์)</h2>
              <p>
                การผ่อนชำระไอดีเกม Golden Spatula จะยึดตามรายละเอียดและเงื่อนไขในเอกสารสัญญาผ่อนชำระที่ทั้งสองฝ่ายตกลงและยืนยันร่วมกัน (ดาวน์ขั้นต่ำ 30% ของราคาป้าย) หากผู้ซื้อผิดนัดชำระหรือไม่ปฏิบัติตามเงื่อนไขสัญญา ทางร้านขอสงวนสิทธิ์ดำเนินการตามข้อตกลงในสัญญาฉบับนั้น
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">5. การปรับปรุงข้อกำหนดและราคาสินค้า</h2>
              <p>
                ทางร้านขอสงวนสิทธิ์ในการปรับเปลี่ยนราคาสินค้า เรทบริการ โปรโมชัน Flash Sale หรือแก้ไขข้อกำหนดการใช้บริการได้ตามความเหมาะสมโดยไม่ต้องแจ้งให้ทราบล่วงหน้า การใช้งานเว็บไซต์ต่อเนื่องถือเป็นการยอมรับข้อกำหนดฉบับล่าสุด
              </p>
            </section>
          </article>
        )}

        {/* ==================== 2. PRIVACY POLICY (PDPA) ==================== */}
        {section === 'privacy' && (
          <article className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5 sm:p-8 space-y-6 text-xs sm:text-sm leading-relaxed text-slate-300">
            <header className="border-b border-slate-800 pb-4 space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
                <Lock className="h-3.5 w-3.5" />
                Privacy Policy • PDPA พ.ศ. 2562
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                นโยบายความเป็นส่วนตัว ({shopName})
              </h1>
              <p className="text-slate-400">
                ร้าน <strong>{shopName}</strong> (เว็บไซต์ <strong>rexiz.net</strong>) เคารพและให้ความสำคัญกับสิทธิความเป็นส่วนตัวและการคุ้มครองข้อมูลส่วนบุคคลของท่าน นโยบายฉบับนี้จัดทำขึ้นเพื่อชี้แจงการเก็บรวบรวม ใช้ เปิดเผย และคุ้มครองข้อมูลส่วนบุคคลตาม <strong>พระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)</strong>
              </p>
            </header>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">1. ข้อมูลส่วนบุคคลที่เราเก็บรวบรวม</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>ข้อมูลบัญชีผู้ใช้และข้อมูลติดต่อ:</strong> ชื่อผู้ใช้ (Username), อีเมล (สำหรับกู้คืนรหัสผ่าน/OTP), รหัสผ่านที่ผ่านการเข้ารหัส (Hashed Password)</li>
                <li><strong>ข้อมูลการทำธุรกรรม:</strong> ประวัติการเติมพอยต์, รหัสอ้างอิงสลิปการโอนเงิน (TransRef) เพื่อป้องกันสลิปซ้ำ, ประวัติการสั่งซื้อสินค้า</li>
                <li><strong>ข้อมูลเกี่ยวกับเกม (กรณีใช้บริการเติมเกม/เกมพาส):</strong> ชื่อตัวละคร/ชื่อผู้ใช้ในเกม Roblox หรือข้อมูลที่ลูกค้าแจ้งผ่านแชทเพื่อส่งมอบบริการ</li>
                <li><strong>ข้อมูลทางเทคนิคและความปลอดภัย:</strong> หมายเลข IP Address, ข้อมูลเบราว์เซอร์/อุปกรณ์, คุกกี้ และข้อมูลการตรวจสอบความปลอดภัยเพื่อป้องกันการเข้าถึงอัตโนมัติ (Anti-Bot)</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">2. วัตถุประสงค์ในการเก็บรวบรวมและใช้ข้อมูล</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>เพื่อดำเนินการสมัครสมาชิก ยืนยันตัวตน ตรวจสอบสลิปโอนเงิน เติมพอยต์ และจัดส่งสินค้าดิจิทัลให้ถูกต้องครบถ้วน</li>
                <li>เพื่อส่งรหัส OTP สำหรับการกู้คืนบัญชีหรือรีเซ็ตรหัสผ่านไปยังอีเมลของท่าน</li>
                <li>เพื่อป้องกันการทุจริต สลิปปลอม สลิปซ้ำ การสแปม และรักษาเสถียรภาพความปลอดภัยของเว็บไซต์</li>
                <li>เพื่อให้บริการหลังการขาย ตอบข้อซักถาม และปฏิบัติตามกฎหมายที่เกี่ยวข้อง</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">3. การเปิดเผยข้อมูลแก่ผู้ให้บริการภายนอก (Third Parties)</h2>
              <p>
                เราจะไม่ขาย ให้เช่า หรือเผยแพร่ข้อมูลส่วนบุคคลของท่านให้แก่บุคคลที่สามเพื่อวัตถุประสงค์ทางการตลาด เว้นแต่จำเป็นต่อการให้บริการผ่านผู้ให้บริการที่ได้มาตรฐานความปลอดภัย ได้แก่:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>ผู้ให้บริการระบบตรวจสอบการชำระเงินและสลิปธนาคาร:</strong> สำหรับตรวจสอบความถูกต้องของรายการโอนเงินและป้องกันสลิปซ้ำ</li>
                <li><strong>ผู้ให้บริการระบบโครงสร้างพื้นฐานและความปลอดภัยเครือข่าย:</strong> สำหรับป้องกันการโจมตี การสแปม และการเข้าถึงโดยอัตโนมัติ (Anti-Bot)</li>
                <li><strong>ผู้ให้บริการระบบส่งอีเมลธุรกรรม:</strong> สำหรับส่งรหัสยืนยันตัวตน (OTP) เพื่อกู้คืนรหัสผ่าน</li>
                <li>การเปิดเผยตามที่กฎหมาย คำสั่งศาล หรือหน่วยงานรัฐที่มีอำนาจกำหนด</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">4. คุกกี้ (Cookies) และมาตรฐานความปลอดภัย</h2>
              <p>
                เว็บไซต์ใช้คุกกี้และ Local Storage เพื่อจดจำสถานะการเข้าสู่ระบบและการตั้งค่าการใช้งาน พร้อมเชื่อมต่อผ่านการเข้ารหัส <strong>HTTPS / TLS</strong> และเก็บรหัสผ่านแบบเข้ารหัส (Hash) ที่ไม่สามารถย้อนกลับเป็นข้อความปกติได้ ทั้งนี้ขอแนะนำให้ท่านเก็บรักษารหัสผ่านเป็นความลับและไม่เปิดเผยแก่ผู้อื่น
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">5. ระยะเวลาการเก็บรักษาและสิทธิของเจ้าของข้อมูล (PDPA)</h2>
              <p>
                เราเก็บรักษาข้อมูลบัญชีและประวัติธุรกรรมตราบเท่าที่จำเป็นต่อการให้บริการ การตรวจสอบย้อนหลัง และการปฏิบัติตามกฎหมาย โดยท่านมีสิทธิตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล (PDPA) ได้แก่ สิทธิในการเข้าถึง ขอรับสำเนา ขอแก้ไข ขอให้ลบ/ทำลาย ขอระงับการใช้ คัดค้านการประมวลผล และเพิกถอนความยินยอม โดยสามารถติดต่อแอดมินผ่านช่องทางด้านล่าง (ทางร้านอาจขอให้ยืนยันตัวตนก่อนดำเนินการ)
              </p>
            </section>
          </article>
        )}

        {/* ==================== 3. REFUND POLICY ==================== */}
        {section === 'refund' && (
          <article className="rounded-2xl border border-slate-800 bg-[#0d1424] p-5 sm:p-8 space-y-6 text-xs sm:text-sm leading-relaxed text-slate-300">
            <header className="border-b border-slate-800 pb-4 space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-300">
                <RefreshCcw className="h-3.5 w-3.5" />
                Refund &amp; Cancellation Policy
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                นโยบายการคืนสินค้าและคืนเงิน ({shopName})
              </h1>
              <p className="text-slate-400">
                เพื่อให้เกิดความชัดเจนและเป็นธรรมกับผู้ใช้บริการทุกท่าน ร้าน <strong>{shopName}</strong> (rexiz.net) ขอแจ้งเงื่อนไขการคืนสินค้าและการคืนเงิน/คืนพอยต์ดังต่อไปนี้
              </p>
            </header>

            <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-400/10 p-4 text-xs text-amber-100">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
              <div>
                <strong>ข้อสำคัญ:</strong> สินค้าและบริการทั้งหมดบนเว็บไซต์ <strong>rexiz.net</strong> เป็น <strong>สินค้าดิจิทัล</strong> (ไอดีเกม, พอยต์ในระบบ, บริการเติม Robux และเกมพาส) ซึ่งไม่สามารถส่งคืนสินค้า และ <strong>ไม่สามารถขอคืนเป็นเงินสดได้</strong> เมื่อระบบได้เติมพอยต์หรือส่งมอบข้อมูลสินค้าแล้ว
              </div>
            </div>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">1. กรณีที่ไม่สามารถยกเลิก เปลี่ยนแปลง หรือคืนเงินได้</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>การเติมพอยต์เข้ากระเป๋าเว็บไซต์สำเร็จแล้ว (พอยต์ใช้แลกซื้อสินค้าในเว็บเท่านั้น ไม่สามารถถอนเป็นเงินสดได้)</li>
                <li>การสั่งซื้อสินค้าที่ระบบได้จัดส่งข้อมูลไอดี (<code className="text-cyan-300">id:password:reward</code>) หรือส่งมอบบริการเสร็จสมบูรณ์แล้ว</li>
                <li>ความผิดพลาดจากการสั่งซื้อของลูกค้าเอง เช่น เลือกตัวละคร/แมพผิด, กรอกชื่อผู้ใช้ในเกมผิด, หรือลืมใช้สิทธิ์ส่วนลด</li>
                <li>การเปลี่ยนใจ (Change of mind) ของผู้สั่งซื้อในทุกกรณี</li>
                <li>การเปลี่ยนแปลงราคาสินค้าหรือโปรโมชัน Flash Sale ที่เกิดขึ้นภายหลังการสั่งซื้อ</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">2. กรณีที่ทางร้านจะคืนพอยต์ / เปลี่ยนสินค้า / คืนเงินให้</h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>กรณีที่ระบบหักพอยต์แล้วแต่เกิดข้อผิดพลาดทางเทคนิค (System Error) ทำให้ไม่ได้รับสินค้าหรือข้อมูลไอดี</li>
                <li>กรณีที่สินค้าหมดสต็อกหรือทางร้านไม่สามารถจัดส่งสินค้าให้ได้จริงตามรายการที่ชำระเงินไว้</li>
                <li>กรณีได้รับไอดี TFT ที่ตรวจสอบร่วมกับแอดมินแล้วพบว่าข้อมูลไม่ถูกต้องหรือไม่ตรงกับรายการที่สั่งซื้อ (กรุณาแจ้งแอดมินพร้อมหลักฐานภายใน 24 ชั่วโมงหลังสั่งซื้อ โดยยังไม่เปลี่ยนแปลงข้อมูลบัญชี)</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="font-display text-base font-bold text-white">3. ระยะเวลาและวิธีการชดเชย</h2>
              <p>
                เมื่อแอดมินตรวจสอบหลักฐานและยืนยันว่าเข้าเงื่อนไขในข้อ 2 ทางร้านจะดำเนินการคืนเป็น <strong>พอยต์เข้ากระเป๋าเว็บไซต์</strong> หรือเปลี่ยนไอดีรายการเดียวกันให้ภายใน 24 ชั่วโมง (หรือหากเป็นการโอนเงินตรงที่ทางร้านไม่สามารถจัดส่งได้ จะโอนคืนเข้าบัญชีเดิมของผู้โอนภายใน 1–3 วันทำการ)
              </p>
            </section>
          </article>
        )}

        {/* Contact Card */}
        <div className="rounded-2xl border border-cyan-500/30 bg-[#0c1426] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="font-display text-sm font-bold text-white">
              ช่องทางติดต่อผู้ดูแลร้าน {shopName}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              หากมีข้อสงสัยเกี่ยวกับข้อกำหนด นโยบาย PDPA หรือแจ้งปัญหาการใช้งาน สามารถติดต่อเราได้โดยตรง
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {fbUrl && (
              <a
                href={fbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500"
              >
                Facebook ส่วนตัว
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {fanpageUrl && (
              <a
                href={fanpageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
              >
                Fanpage ร้าน
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {discordUrl && (
              <a
                href={discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5865F2] px-3.5 py-2 text-xs font-bold text-white hover:brightness-110"
              >
                Discord
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </main>

      <AuthModal
        open={authModalOpen}
        initialMode="login"
        turnstileSiteKey={settings?.turnstile_site_key || ''}
        onClose={() => setAuthModalOpen(false)}
        onAuthed={(u) => setUser(u)}
      />
    </div>
  );
}
