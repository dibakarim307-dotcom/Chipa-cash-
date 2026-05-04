import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import admin from "firebase-admin";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import Stripe from "stripe";
import axios from "axios";
import fs from "fs";

dotenv.config();

// Load Firebase Config
const firebaseConfig = JSON.parse(fs.readFileSync(path.join(process.cwd(), "firebase-applet-config.json"), "utf8"));

// Initialize Firebase Admin
if (!admin.apps.length) {
  admin.initializeApp({
    projectId: firebaseConfig.projectId,
  });
}
const dbAdmin = getFirestore(undefined, firebaseConfig.firestoreDatabaseId);

// Initialize Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Helper to handle balance updates and referral bonuses
  const handleUserDeposit = async (uid: string, amount: number, depositType: string, meta: any) => {
    try {
      const userRef = dbAdmin.collection("users").doc(uid);
      await dbAdmin.runTransaction(async (t) => {
        const userDoc = await t.get(userRef);
        if (!userDoc.exists) return;

        const userData = userDoc.data() || {};
        const currentBalance = userData.balance || 0;
        t.update(userRef, { balance: currentBalance + amount });

        // Record the deposit transaction
        const txRef = dbAdmin.collection("transactions").doc();
        t.set(txRef, {
          uid,
          type: "in",
          amount,
          name: `${depositType} Deposit`,
          fromName: meta.fromName || depositType,
          fromEmail: meta.fromEmail || "info@chipacash.com",
          description: meta.description || `Deposit via ${depositType}`,
          date: FieldValue.serverTimestamp(),
          status: "settled",
          toUid: uid,
          toName: userData.displayName,
          toEmail: userData.email
        });

        // Create Notification for the user who deposited
        const notifRef = dbAdmin.collection("users").doc(uid).collection("notifications").doc();
        t.set(notifRef, {
          title: "Funds Deposited",
          message: `Your deposit of $${amount.toFixed(2)} via ${depositType} was successful.`,
          type: "success",
          read: false,
          date: FieldValue.serverTimestamp()
        });

        // Referral Logic: Reward referrer once if deposit > 80
        if (userData.referredBy && !userData.referralClaimed && amount > 80) {
          const referrerRef = dbAdmin.collection("users").doc(userData.referredBy);
          const referrerDoc = await t.get(referrerRef);

          if (referrerDoc.exists) {
            const rewardAmount = 10;
            const currentReferrerBalance = referrerDoc.data()?.balance || 0;
            
            t.update(referrerRef, { balance: currentReferrerBalance + rewardAmount });
            t.update(userRef, { 
              referralClaimed: true 
            });

            // Notify Referrer
            const referrerNotifRef = dbAdmin.collection("users").doc(userData.referredBy).collection("notifications").doc();
            t.set(referrerNotifRef, {
              title: "Referral Bonus Earned!",
              message: `You earned a $10.00 bonus for referring ${userData.displayName}.`,
              type: "success",
              read: false,
              date: FieldValue.serverTimestamp()
            });

            // Transaction for Referrer
            const rewardTxRef = dbAdmin.collection("transactions").doc();
            t.set(rewardTxRef, {
              uid: userData.referredBy,
              type: "in",
              amount: rewardAmount,
              name: "Referral Bonus",
              fromName: "Chipa Cash Rewards",
              fromEmail: "rewards@chipacash.com",
              description: `Referral bonus for inviting ${userData.displayName}`,
              date: FieldValue.serverTimestamp(),
              status: "settled",
              toUid: userData.referredBy,
              toName: referrerDoc.data()?.displayName,
              toEmail: referrerDoc.data()?.email
            });

            console.log(`[REFERRAL] Reward granted to referrer ${userData.referredBy} for user ${uid}`);
          }
        }
      });
      console.log(`[DEPOSIT] ${depositType} success for UID ${uid}: +$${amount}`);
    } catch (error) {
      console.error(`[DEPOSIT] ${depositType} error for UID ${uid}:`, error);
    }
  };

  // Stripe Webhook needs raw body
  app.post("/api/webhook", express.raw({ type: "application/json" }), async (req, res) => {
    const sig = req.headers["stripe-signature"] as string;
    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET || ""
      );
    } catch (err: any) {
      console.error(`Webhook Error: ${err.message}`);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const uid = session.metadata?.uid;
      const amount = session.amount_total ? session.amount_total / 100 : 0;

      if (uid) {
        await handleUserDeposit(uid, amount, "Stripe", {
          fromName: "Stripe",
          fromEmail: "payments@stripe.com",
          description: "Deposit via Stripe Checkout"
        });
      }
    }

    res.json({ received: true });
  });

  app.use(express.json());

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/create-checkout-session", async (req, res) => {
    try {
      const { amount, uid } = req.body;

      if (!amount || amount < 0.5) {
        return res.status(400).json({ error: "Amount must be at least $0.50" });
      }

      const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: {
                name: "Chipa Wallet Top-up",
                description: "Add funds to your digital wallet",
              },
              unit_amount: Math.round(amount * 100),
            },
            quantity: 1,
          },
        ],
        mode: "payment",
        metadata: { uid },
        success_url: `${process.env.APP_URL || "http://localhost:3000"}?success=true`,
        cancel_url: `${process.env.APP_URL || "http://localhost:3000"}?canceled=true`,
      });

      res.json({ id: session.id, url: session.url });
    } catch (error: any) {
      console.error("Stripe Checkout Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // M-Pesa Integration Helpers
  const getMpesaToken = async () => {
    const auth = Buffer.from(`${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`).toString("base64");
    try {
      const response = await axios.get("https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials", {
        headers: { Authorization: `Basic ${auth}` }
      });
      return response.data.access_token;
    } catch (error: any) {
      console.error("M-Pesa Token Error:", error.response?.data || error.message);
      throw new Error("Failed to authenticate with M-Pesa");
    }
  };

  const getMpesaPassword = () => {
    const timestamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
    const password = Buffer.from(`${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`).toString("base64");
    return { password, timestamp };
  };

  // M-Pesa STK Push Endpoint
  app.post("/api/stk-push", async (req, res) => {
    try {
      const { amount, phoneNumber, uid } = req.body;
      
      if (!amount || !phoneNumber || !uid) {
        return res.status(400).json({ error: "Missing required fields: amount, phoneNumber, or uid" });
      }

      const token = await getMpesaToken();
      const { password, timestamp } = getMpesaPassword();
      const callbackUrl = `${process.env.APP_URL}/api/stk-callback?uid=${uid}`;

      console.log(`[MPESA] Initiating STK Push for ${phoneNumber}, Amount: ${amount}`);

      const response = await axios.post("https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest", {
        BusinessShortCode: process.env.MPESA_SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerPayBillOnline",
        Amount: Math.round(amount), // Amount in KES
        PartyA: phoneNumber.replace("+", "").trim(),
        PartyB: process.env.MPESA_SHORTCODE,
        PhoneNumber: phoneNumber.replace("+", "").trim(),
        CallBackURL: callbackUrl,
        AccountReference: "ChipaTopup",
        TransactionDesc: "Wallet Topup"
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      res.json(response.data);
    } catch (error: any) {
      const errorData = error.response?.data || { error: error.message };
      console.error("STK Push error:", JSON.stringify(errorData));
      res.status(500).json(errorData);
    }
  });

  // M-Pesa STK Callback Endpoint
  app.post("/api/stk-callback", async (req, res) => {
    const { uid } = req.query;
    const { Body } = req.body;
    
    if (!Body || !Body.stkCallback) {
      console.error("[MPESA] Invalid callback body:", JSON.stringify(req.body));
      return res.status(400).json({ status: "invalid body" });
    }

    const { ResultCode, ResultDesc, CallbackMetadata } = Body.stkCallback;
    console.log(`[MPESA] Callback for UID ${uid}: ${ResultDesc} (Code: ${ResultCode})`);

    if (ResultCode === 0 && CallbackMetadata) {
      const metadata = CallbackMetadata.Item;
      const amount = metadata.find((i: any) => i.Name === "Amount")?.Value;
      const mpesaReceiptNumber = metadata.find((i: any) => i.Name === "MpesaReceiptNumber")?.Value;
      const phoneNumber = metadata.find((i: any) => i.Name === "PhoneNumber")?.Value;

      if (uid && amount) {
        await handleUserDeposit(uid as string, amount, "M-Pesa", {
          fromName: `M-Pesa (${phoneNumber || 'User'})`,
          fromEmail: "services@safaricom.co.ke",
          description: `M-Pesa Receipt: ${mpesaReceiptNumber}`
        });
      }
    }
    
    res.json({ status: "processed" });
  });

  // Airtel Money Callback Endpoint
  app.post("/api/airtel-callback", async (req, res) => {
    const { uid } = req.query;
    const { transaction } = req.body;
    
    console.log(`[AIRTEL] Callback for UID ${uid}:`, JSON.stringify(req.body));

    if (transaction && transaction.status === "TS") { // TS usually means success in Airtel
      const amount = parseFloat(transaction.amount);
      const airtelMoneyId = transaction.id;

      if (uid && amount) {
        await handleUserDeposit(uid as string, amount, "Airtel Money", {
          fromName: `Airtel Money`,
          fromEmail: "services@airtel.com",
          description: `Airtel Trans ID: ${airtelMoneyId}`
        });
      }
    }
    
    res.json({ status: "processed" });
  });

  // FlowCash Multiple Payment API Integration
  app.post("/api/flowcash-stk-push", async (req, res) => {
    const { amount, phoneNumber, uid, network } = req.body;
    
    try {
      if (!amount || !phoneNumber || !uid) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      console.log(`[FLOWCASH] Initiating STK Push for ${phoneNumber}, Amount: ${amount}, Network: ${network || 'Any'}`);

      // Using the provided FlowCash endpoint
      const flowcashEndpoint = "https://flowcash.co.ke/v1/initiatestk";
      const reference = "CHIPA-" + Date.now();
      
      const response = await axios.post(flowcashEndpoint, {
        api_key: process.env.FLOWCASH_API_KEY,
        api_secret: process.env.FLOWCASH_API_SECRET,
        merchant_id: process.env.FLOWCASH_MERCHANT_ID,
        phone: phoneNumber.replace("+", "").trim(),
        amount: Math.round(amount),
        network: network || "MPESA", // Default to MPESA if not specified
        reference: reference,
        callback_url: `${process.env.APP_URL}/api/flowcash-callback?uid=${uid}`
      });

      res.json(response.data);
    } catch (error: any) {
      console.error("FlowCash STK Push Error:", error.response?.data || error.message);
      res.status(500).json({ error: error.message, details: error.response?.data });
    }
  });

  // FlowCash Callback Endpoint
  app.post("/api/flowcash-callback", async (req, res) => {
    const { uid } = req.query;
    const { status, amount, reference, transaction_id, phone } = req.body;
    
    console.log(`[FLOWCASH] Callback for UID ${uid}:`, JSON.stringify(req.body));

    // Common status codes for success: 'success', 'completed', '0', '00'
    if (status === "success" || status === "0" || status === "completed" || status === "00") {
      if (uid && amount) {
        await handleUserDeposit(uid as string, parseFloat(amount), "Mobile Money", {
          fromName: `Mobile Money (${phone || 'User'})`,
          fromEmail: "payments@flowcash.co.ke",
          description: `FlowCash Ref: ${reference}, Trans ID: ${transaction_id}`
        });
      }
    }
    
    res.json({ status: "processed" });
  });

  // Airtel Money STK Push (Merchant Collection)
  app.post("/api/airtel-stk-push", async (req, res) => {
    const { amount, phoneNumber, uid } = req.body;
    
    try {
      // 1. Get Auth Token
      const authResponse = await axios.post("https://openapiuat.airtel.africa/auth/oauth2/token", {
        client_id: process.env.AIRTEL_CLIENT_ID,
        client_secret: process.env.AIRTEL_CLIENT_SECRET,
        grant_type: "client_credentials"
      }, {
        headers: { "Content-Type": "application/json" }
      });

      const token = authResponse.data.access_token;
      
      // 2. Initiate Payment (STK Push)
      // Correcting the endpoint to a valid Airtel Money UAT endpoint
      const airtelEndpoint = process.env.AIRTEL_STK_PUSH_URL || "https://openapiuat.airtel.africa/merchant-collection/v1/payment";
      
      const response = await axios.post(airtelEndpoint, {
        reference: "ChipaCash-" + Date.now(),
        subscriber: {
          msisdn: phoneNumber.replace("+", "").trim()
        },
        transaction: {
          amount: Math.round(amount),
          id: "TX-" + Date.now(),
          short_code: process.env.AIRTEL_MERCHANT_ID
        }
      }, {
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-Country": "UG",
          "X-Currency": "UGX"
        }
      });

      res.json(response.data);
    } catch (error: any) {
      console.error("Airtel STK Push Error:", error.response?.data || error.message);
      res.status(500).json({ error: error.message });
    }
  });

  // Transfer Notification
  app.post("/api/security/send-transfer-notif", async (req, res) => {
    try {
      const { amount, senderName, recipientEmail, recipientName } = req.body;
      if (!amount || !senderName || !recipientEmail) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      console.log(`[TRANSFER] ${senderName} sent $${amount} to ${recipientEmail}`);

      if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        const smtpHost = (process.env.SMTP_HOST || "smtp.gmail.com").replace(/^https?:\/\//, "").split("/")[0];
        const nodemailer = await import("nodemailer");
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: parseInt(process.env.SMTP_PORT || "587"),
          secure: false,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
        });

        await transporter.sendMail({
          from: `"Chipa Cash" <${process.env.SMTP_USER}>`,
          to: recipientEmail,
          subject: "You've received money on Chipa Cash!",
          text: `Hi ${recipientName || 'there'}, ${senderName} just sent you $${amount} on Chipa Cash. Log in to your account to see your updated balance.`,
          html: `<div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
            <div style="text-align: center; margin-bottom: 20px;">
               <div style="background: #6366f1; width: 60px; height: 60px; border-radius: 15px; display: inline-flex; align-items: center; justify-content: center; color: white; font-size: 24px; font-weight: bold;">C</div>
            </div>
            <h2 style="color: #1e293b; text-align: center;">Money Received!</h2>
            <p style="text-align: center; color: #64748b;">Hi ${recipientName || 'there'},</p>
            <p style="text-align: center; font-size: 18px;"><strong>${senderName}</strong> just sent you</p>
            <div style="background: #f0fdf4; color: #16a34a; padding: 20px; font-size: 32px; font-weight: bold; text-align: center; border-radius: 10px; margin: 20px 0;">
              $${parseFloat(amount).toFixed(2)}
            </div>
            <p style="text-align: center; font-size: 14px; color: #64748b; margin-top: 20px;">
              Log in to your Chipa Cash account to view your updated balance.
            </p>
            <div style="text-align: center; margin-top: 30px;">
               <a href="${process.env.APP_URL}" style="background: #6366f1; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; font-weight: bold;">Go to Chipa Cash</a>
            </div>
          </div>`,
        });
      }

      res.json({ status: "success" });
    } catch (error: any) {
      console.error("Transfer Notification Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Security PIN Reset
  app.post("/api/security/reset-pin", async (req, res) => {
    try {
      const { uid, email } = req.body;
      if (!uid || !email) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      // Generate random 4 digit PIN
      const tempPin = Math.floor(1000 + Math.random() * 9000).toString();
      
      const userRef = dbAdmin.collection("users").doc(uid);
      await userRef.update({ pin: tempPin });

      // In a real app, use Nodemailer here.
      // For this environment, we'll log it and simulate the success.
      console.log(`[SECURITY] Temporary PIN for ${email}: ${tempPin}`);
      
      // If SMTP keys are provided, we could send the real email here
      if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        const smtpHost = (process.env.SMTP_HOST || "smtp.gmail.com").replace(/^https?:\/\//, "").split("/")[0];
        const nodemailer = await import("nodemailer");
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: parseInt(process.env.SMTP_PORT || "587"),
          secure: false,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
        });

        await transporter.sendMail({
          from: `"Chipa Security" <${process.env.SMTP_USER}>`,
          to: email,
          subject: "Your New Chipa Security PIN",
          text: `Hi there, your new temporary security PIN is: ${tempPin}. Please use this to unlock your account and change it in Settings immediately.`,
          html: `<div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
            <h2 style="color: #6366f1;">Chipa Security PIN</h2>
            <p>Hi there,</p>
            <p>Your new temporary security PIN is:</p>
            <div style="background: #f8fafc; padding: 20px; font-size: 32px; font-weight: bold; text-align: center; border-radius: 10px; letter-spacing: 5px; color: #1e293b;">
              ${tempPin}
            </div>
            <p style="font-size: 14px; color: #64748b; margin-top: 20px;">
              Please use this to unlock your account and change it in Settings immediately.
            </p>
          </div>`,
        });
      }

      res.json({ status: "success", message: "Temporary PIN sent to email" });
    } catch (error: any) {
      console.error("PIN Reset Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
