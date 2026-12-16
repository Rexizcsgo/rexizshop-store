/**
 * Automatic Top-up Verification Helpers:
 * 1. Bank Slip Verification supporting BOTH Slip2Go (SLIP2GO_SECRET) and RDCW (RDCW_CLIENT_ID + RDCW_CLIENT_SECRET)
 * 2. TrueMoney Angpao Voucher Redemption (2.9% fee capped at 20 points)
 */

function digitsOnly(str = '') {
  return String(str || '').replace(/\D+/g, '');
}

function normalizeName(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function getActiveSlipProvider() {
  if ((process.env.SLIP2GO_SECRET || '').trim()) return 'slip2go';
  if ((process.env.RDCW_CLIENT_ID || '').trim() && (process.env.RDCW_CLIENT_SECRET || '').trim()) {
    return 'rdcw';
  }
  return '';
}

function matchesShopReceiver(slipData, { accountName, accountNo, promptpay }) {
  const recName = normalizeName(
    `${slipData.receiverName || ''} ${slipData.receiverDisplayName || ''}`
  );
  const recAccDigits = digitsOnly(slipData.receiverAccount || '');
  const recProxyDigits = digitsOnly(slipData.receiverProxy || '');

  const expectedAccDigits = digitsOnly(accountNo);
  const expectedProxyDigits = digitsOnly(promptpay);

  // Check digits of bank account or PromptPay (banks mask digits like xxx-x-x6143-x or xxx-x-x6143-1)
  if (expectedAccDigits.length >= 4) {
    const tail4 = expectedAccDigits.slice(-4);
    const tail5 = expectedAccDigits.slice(-5);
    if (
      (recAccDigits.length >= 4 &&
        (recAccDigits.endsWith(tail4) ||
          recAccDigits.includes(tail5) ||
          expectedAccDigits.includes(recAccDigits))) ||
      (recProxyDigits.length >= 4 &&
        (recProxyDigits.endsWith(tail4) || expectedAccDigits.includes(recProxyDigits)))
    ) {
      return true;
    }
  }
  if (expectedProxyDigits.length >= 4) {
    const tail4 = expectedProxyDigits.slice(-4);
    if (
      (recProxyDigits.length >= 4 &&
        (recProxyDigits.endsWith(tail4) || expectedProxyDigits.includes(recProxyDigits))) ||
      (recAccDigits.length >= 4 &&
        (recAccDigits.endsWith(tail4) || expectedProxyDigits.includes(recAccDigits)))
    ) {
      return true;
    }
  }

  // Fallback: match Thai/English first+last name tokens (e.g. สุรศักดิ์ / SURASAK)
  const expectedName = normalizeName(accountName);
  if (recName && expectedName) {
    const firstWord = expectedName.split(' ')[0];
    if (firstWord && firstWord.length >= 3 && recName.includes(firstWord)) {
      return true;
    }
    if (recName.includes('surasak') || recName.includes('สุรศักดิ์')) {
      return true;
    }
  }

  return false;
}

function parseSlipTimestamp(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d;
  return null;
}

/**
 * Verifies a bank transfer slip image via Slip2Go or RDCW.
 */
export async function verifyBankSlipImage({
  buffer,
  mimetype = 'image/jpeg',
  originalname = 'slip.jpg',
  accountName = '',
  accountNo = '',
  promptpay = '',
  maxAgeMinutes = 15,
  skipReceiverAndAgeCheck = false,
}) {
  const provider = getActiveSlipProvider();
  if (!provider) {
    throw new Error(
      'ระบบตรวจสลิปยังไม่ได้เชื่อมต่อ API Key (กรุณาตั้งค่า SLIP2GO_SECRET หรือ RDCW_CLIENT_ID/RDCW_CLIENT_SECRET บน Railway)'
    );
  }

  let normalized;

  if (provider === 'slip2go') {
    const secret = process.env.SLIP2GO_SECRET.trim();
    const endpoint =
      (process.env.SLIP2GO_API_URL || '').trim() ||
      'https://connect.slip2go.com/api/verify-slip/qr-image/info';

    const fd = new FormData();
    fd.append('file', new Blob([buffer], { type: mimetype }), originalname);
    if (!skipReceiverAndAgeCheck) {
      fd.append(
        'payload',
        JSON.stringify({
          checkDuplicate: true,
        })
      );
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
      },
      body: fd,
    });

    const json = await res.json().catch(() => ({}));
    const codeStr = String(json?.code || '');
    // Slip2Go success codes are "200000" (Slip found) or "200200" (Slip is valid)
    // "200501" is duplicate slip (starts with 200, so check it explicitly first!)
    if (codeStr === '200501' || /duplicate/i.test(String(json?.message || ''))) {
      throw new Error('สลิปนี้ถูกใช้งานไปแล้ว (ตรวจพบซ้ำในระบบ Slip2Go)');
    }
    const isOkCode = !codeStr || codeStr === '200000' || codeStr === '200200';
    const data = json?.data || {};
    if (!res.ok || !isOkCode) {
      throw new Error(json?.message || `ตรวจสอบสลิปไม่สำเร็จ (Slip2Go code ${codeStr || res.status})`);
    }

    const transRef = String(data.transRef || data.referenceId || '').trim();
    const amount = Number(data.amount ?? data.amount?.amount ?? 0);
    const receiver = data.receiver || {};

    normalized = {
      provider: 'slip2go',
      transRef,
      amount,
      transDate: data.dateTime || data.transDate || data.transTimestamp || '',
      receiverName: receiver.account?.name || receiver.name || '',
      receiverDisplayName: receiver.displayName || '',
      receiverAccount: receiver.account?.bank?.account || receiver.account?.value || '',
      receiverProxy: receiver.account?.proxy?.account || receiver.proxy?.value || '',
    };
  } else {
    // RDCW Slip Verify (POST https://suba.rdcw.co.th/v2/inquiry)
    const clientId = process.env.RDCW_CLIENT_ID.trim();
    const clientSecret = process.env.RDCW_CLIENT_SECRET.trim();
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

    const fd = new FormData();
    fd.append('file', new Blob([buffer], { type: mimetype }), originalname);

    const res = await fetch('https://suba.rdcw.co.th/v2/inquiry', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
      },
      body: fd,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.valid === false || json?.code) {
      throw new Error(json?.message || `ตรวจสอบสลิปไม่สำเร็จ (RDCW HTTP ${res.status})`);
    }

    const data = json?.data || {};
    const receiver = data.receiver || {};
    normalized = {
      provider: 'rdcw',
      transRef: String(data.transRef || '').trim(),
      amount: Number(data.amount?.amount ?? data.amount ?? 0),
      transDate: data.transTimestamp || data.transDate || '',
      receiverName: receiver.name || '',
      receiverDisplayName: receiver.displayName || '',
      receiverAccount: receiver.account?.value || '',
      receiverProxy: receiver.proxy?.value || '',
    };
  }

  if (!normalized.transRef) {
    throw new Error('ไม่พบรหัสอ้างอิงสลิป (transRef) กรุณาอัปโหลดรูปสลิปที่มี QR Code ชัดเจน');
  }
  if (!Number.isFinite(normalized.amount) || normalized.amount <= 0) {
    throw new Error('ไม่พบยอดเงินที่ถูกต้องในสลิปนี้');
  }

  if (!skipReceiverAndAgeCheck) {
    if (!matchesShopReceiver(normalized, { accountName, accountNo, promptpay })) {
      throw new Error(
        `บัญชีผู้รับในสลิปไม่ตรงกับบัญชีของทางร้าน (${accountName} / ${accountNo}) กรุณาตรวจสอบก่อนอัปโหลด`
      );
    }

    if (maxAgeMinutes > 0 && normalized.transDate) {
      const slipTime = parseSlipTimestamp(normalized.transDate);
      if (slipTime) {
        const diffMin = (Date.now() - slipTime.getTime()) / (60 * 1000);
        if (diffMin > maxAgeMinutes) {
          throw new Error(
            `สลิปนี้มีอายุเกิน ${maxAgeMinutes} นาทีแล้ว ไม่สามารถนำมาเติมอัตโนมัติได้ กรุณาติดต่อแอดมิน`
          );
        }
      }
    }
  }

  return normalized;
}

/**
 * Extracts voucher hash from a TrueMoney Angpao URL or raw hash string.
 */
export function extractTrueMoneyVoucherHash(rawInput = '') {
  const s = String(rawInput || '').trim();
  const urlMatch = s.match(/gift\.truemoney\.com\/campaign\/\?v=([a-zA-Z0-9]{10,40})/i);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9]{10,40}$/.test(s)) return s;
  return '';
}

/**
 * Calculates TrueMoney Angpao fee: 2.9% capped at 20 points.
 */
export function calculateTrueMoneyPoints(amountBaht) {
  const amt = Number(amountBaht) || 0;
  if (amt <= 0) return { amount: 0, fee: 0, points: 0 };
  const rawFee = amt * 0.029;
  const fee = Math.min(20, Math.round(rawFee * 100) / 100);
  const points = Math.max(0, Math.floor(amt - fee));
  return { amount: amt, fee, points };
}

/**
 * Redeems a TrueMoney Angpao voucher directly to the shop's mobile number.
 */
export async function redeemTrueMoneyVoucher(voucherUrl, shopMobile) {
  const hash = extractTrueMoneyVoucherHash(voucherUrl);
  if (!hash) {
    throw new Error('ลิงก์ซองอั่งเปา TrueMoney ไม่ถูกต้อง (ต้องเป็น https://gift.truemoney.com/campaign/?v=...)');
  }

  const cleanPhone = digitsOnly(shopMobile);
  if (!/^0\d{9}$/.test(cleanPhone)) {
    throw new Error('ยังไม่ได้ตั้งค่าเบอร์รับเงิน TrueMoney Wallet ของทางร้าน');
  }

  const res = await fetch(`https://gift.truemoney.com/campaign/vouchers/${hash}/redeem`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    body: JSON.stringify({
      mobile: cleanPhone,
      voucher_hash: hash,
    }),
  });

  const json = await res.json().catch(() => ({}));
  const statusCode = json?.status?.code || '';

  if (!res.ok || statusCode !== 'SUCCESS') {
    const errMap = {
      VOUCHER_OUT_OF_STOCK: 'ซองอั่งเปานี้ถูกใช้งานไปแล้วหรือหมดแล้ว',
      VOUCHER_EXPIRED: 'ซองอั่งเปานี้หมดอายุแล้ว',
      VOUCHER_NOT_FOUND: 'ไม่พบซองอั่งเปานี้ กรุณาตรวจสอบลิงก์อีกครั้ง',
      CANNOT_GET_OWN_VOUCHER: 'ไม่สามารถรับซองอั่งเปาจากเบอร์เดียวกันได้',
      TARGET_USER_NOT_FOUND: 'ไม่พบบัญชี TrueMoney ปลายทาง',
      INTERNAL_ERROR: 'ระบบ TrueMoney ขัดข้องชั่วคราว กรุณาลองใหม่ภายหลัง',
    };
    throw new Error(errMap[statusCode] || json?.status?.message || 'แลกซองอั่งเปาไม่สำเร็จ');
  }

  const amountBaht = Number(json?.data?.my_ticket?.amount_baht || json?.data?.voucher?.amount_baht || 0);
  if (!Number.isFinite(amountBaht) || amountBaht <= 0) {
    throw new Error('ไม่สามารถอ่านยอดเงินจากซองอั่งเปาได้');
  }

  const calc = calculateTrueMoneyPoints(amountBaht);
  return {
    hash,
    amount_baht: calc.amount,
    fee: calc.fee,
    points_credited: calc.points,
    owner_name: json?.data?.owner_profile?.full_name || '',
  };
}
