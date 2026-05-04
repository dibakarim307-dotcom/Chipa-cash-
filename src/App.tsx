/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from "react";
import { useState, useEffect } from "react";
import { 
  Wallet, 
  ArrowUpRight, 
  ArrowDownLeft, 
  History, 
  Plus, 
  Send, 
  Settings, 
  LayoutDashboard, 
  CreditCard, 
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Menu,
  LogOut,
  ArrowRight,
  User as UserIcon,
  Mail,
  Lock,
  Loader2,
  Filter,
  Calendar,
  Smartphone,
  RefreshCw,
  Eye,
  EyeOff,
  ShoppingBag,
  Search,
  Share2,
  Zap,
  Copy,
  Check,
  Fingerprint,
  ShieldCheck,
  ShieldAlert,
  Building2,
  Coins,
  X,
  Bell
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger 
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Toaster, toast } from "sonner";
import axios from "axios";

// Firebase Imports
import { auth, db } from "./firebase";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  User as FirebaseUser
} from "firebase/auth";
import { 
  doc, 
  setDoc, 
  getDoc, 
  onSnapshot, 
  collection, 
  query, 
  where, 
  orderBy, 
  addDoc, 
  getDocs,
  serverTimestamp,
  runTransaction,
  writeBatch,
  or,
  limit
} from "firebase/firestore";

interface Transaction {
  id: string;
  type: "in" | "out";
  amount: number;
  fee?: number;
  name: string;
  description: string;
  date: any;
  status: "settled" | "pending" | "failed";
  fromUid?: string;
  toUid?: string;
  fromName?: string;
  fromEmail?: string;
  toName?: string;
  toEmail?: string;
  cardId?: string;
}

interface CardData {
  id: string;
  last4: string;
  number?: string;
  cvv: string;
  brand: string;
  expiryMonth: number;
  expiryYear: number;
  cardholderName: string;
  isDefault: boolean;
  createdAt: any;
}

interface Payout {
  id: string;
  amount: number;
  status: "pending" | "completed" | "failed";
  date: any;
  method: string;
}

interface UserData {
  uid: string;
  email: string;
  displayName: string;
  balance: number;
  createdAt: any;
  credentialId?: string; // For WebAuthn enrollment
  pin?: string; // Stored PIN
  authProvider?: "google" | "password";
  referredBy?: string;
  referralClaimed?: boolean;
}

interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error";
  read: boolean;
  date: any;
}

// Error Handling Helper
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  
  if (errorMessage.includes("Quota exceeded")) {
    toast.error("Firestore quota exceeded. This will reset tomorrow. See pricing for details.", { duration: 8000 });
  }

  const errInfo: FirestoreErrorInfo = {
    error: errorMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  toast.error(`Database error: ${errInfo.error}`);
  throw new Error(JSON.stringify(errInfo));
}


// Components
const NavItem = ({ icon, label, active = false, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick?: () => void }) => {
  return (
    <button 
      onClick={onClick}
      className={`flex items-center w-full gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all ${
        active 
          ? "bg-[#F0F4FF] text-primary shadow-sm" 
          : "text-text-muted hover:bg-background hover:text-text-main"
      }`}
    >
      {icon}
      {label}
    </button>
  );
};

const TransactionItem: React.FC<{ 
  transaction: Transaction, 
  currentUserId?: string,
  onSelect?: (tx: Transaction) => void
}> = ({ transaction: tx, currentUserId, onSelect }) => {
  const isIncoming = tx.toUid === currentUserId || (tx.type === 'in' && !tx.toUid);
  
  // Determine display name and email (show the "other" party)
  const displayName = isIncoming 
    ? (tx.fromName || tx.name) 
    : (tx.toName || tx.name);
  
  const displayEmail = isIncoming 
    ? tx.fromEmail 
    : tx.toEmail;

  return (
    <div 
      className="flex items-center justify-between p-4 bg-white hover:bg-background/50 transition-colors cursor-pointer rounded-2xl group"
      onClick={() => onSelect?.(tx)}
    >
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${
          isIncoming ? 'bg-success/10 text-success' : 'bg-background text-text-muted'
        }`}>
          {isIncoming ? <ArrowDownLeft size={20} /> : <ArrowUpRight size={20} />}
        </div>
        <div className="overflow-hidden">
          <p className="font-bold text-sm group-hover:text-primary transition-colors truncate">
            {isIncoming ? 'From: ' : 'To: '}{displayName}
          </p>
          <div className="flex items-center gap-2">
            <p className="text-text-muted text-[10px] uppercase font-bold tracking-wider">
              {tx.date?.seconds ? new Date(tx.date.seconds * 1000).toLocaleDateString() : 'Pending'}
            </p>
            {displayEmail && (
              <>
                <span className="text-text-muted/30">•</span>
                <p className="text-text-muted text-[10px] lowercase font-medium truncate max-w-[120px]">
                  {displayEmail}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="text-right shrink-0">
        <p className={`font-bold ${isIncoming ? 'text-success' : 'text-text-main'}`}>
          {isIncoming ? '+' : '-'}${isIncoming ? tx.amount.toFixed(2) : (tx.amount + (tx.fee || 0)).toFixed(2)}
        </p>
        {!isIncoming && tx.fee && tx.fee > 0 && (
          <p className="text-[8px] text-primary font-black uppercase tracking-widest mt-0.5">
            Incl. ${tx.fee.toFixed(2)} Fee
          </p>
        )}
        <Badge variant="outline" className={`text-[8px] h-4 rounded-full border-border uppercase mt-1 ${
          tx.status === 'settled' ? 'bg-success/5 text-success border-success/20' : 
          tx.status === 'pending' ? 'bg-amber-50 text-amber-600 border-amber-200' : 
          'bg-destructive/5 text-destructive border-destructive/20'
        }`}>
          {tx.status}
        </Badge>
      </div>
    </div>
  );
};

const PayoutItem: React.FC<{ payout: Payout }> = ({ payout }) => {
  const statusColors = {
    pending: "bg-amber-100 text-amber-700 border-amber-200",
    completed: "bg-emerald-100 text-emerald-700 border-emerald-200",
    failed: "bg-rose-100 text-rose-700 border-rose-200"
  };

  return (
    <div className="flex items-center justify-between p-6 bg-white hover:bg-slate-50 transition-all border-b border-slate-100 last:border-0 first:rounded-t-[32px] last:rounded-b-[32px]">
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
           payout.status === 'completed' ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-500'
        }`}>
          <ArrowUpRight size={22} />
        </div>
        <div>
          <p className="font-bold text-slate-900 font-sans">${payout.amount.toFixed(2)} Payout</p>
          <p className="text-slate-500 text-xs font-medium">
            {payout.date?.seconds ? new Date(payout.date.seconds * 1000).toLocaleString() : 
             (payout.date instanceof Date ? payout.date.toLocaleString() : 'Processing')} • {payout.method}
          </p>
        </div>
      </div>
      <Badge variant="outline" className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${statusColors[payout.status]}`}>
        {payout.status}
      </Badge>
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cards, setCards] = useState<CardData[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  
  // Auth Form State
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");

  // Action State
  const [isSendDialogOpen, setIsSendDialogOpen] = useState(false);
  const [isCardDialogOpen, setIsCardDialogOpen] = useState(false);
  const [sendAmount, setSendAmount] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"dashboard" | "wallet" | "payouts" | "cards" | "settings" | "notifications">("dashboard");
  const [isDepositDialogOpen, setIsDepositDialogOpen] = useState(false);
  const [depositAmount, setDepositAmount] = useState("50");
  const [depositMethod, setDepositMethod] = useState<"stripe" | "mpesa" | "airtel">("stripe");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Payout Filters
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<string>("all");
  const [payoutDateStart, setPayoutDateStart] = useState<string>("");
  const [payoutDateEnd, setPayoutDateEnd] = useState<string>("");

  const [isPayoutDialogOpen, setIsPayoutDialogOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState<"stripe" | "mpesa" | "airtel" | "linkpay">("stripe");
  const [payoutDetails, setPayoutDetails] = useState("");

  const [isAppLocked, setIsAppLocked] = useState(true);
  const [securityOnLaunch, setSecurityOnLaunch] = useState(false);

  // Transaction Filters
  const [txSearchQuery, setTxSearchQuery] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState<"all" | "in" | "out">("all");
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [isTxDetailOpen, setIsTxDetailOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const [isBiometricAvailable, setIsBiometricAvailable] = useState<boolean>(false);
  const [isInIframe, setIsInIframe] = useState<boolean>(false);
  const [isProcessingTransaction, setIsProcessingTransaction] = useState(false);

  useEffect(() => {
    // Check for biometric support and iframe status
    const checkBiometrics = async () => {
      const available = !!(window.PublicKeyCredential && 
                          await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      setIsBiometricAvailable(available);
      setIsInIframe(window.self !== window.top);
    };
    checkBiometrics();
  }, []);

  const [isBiometricDialogOpen, setIsBiometricDialogOpen] = useState(false);
  const [biometricTargetCardId, setBiometricTargetCardId] = useState<string | null>(null);
  const [isBiometricScanning, setIsBiometricScanning] = useState(false);
  const [isBiometricSuccess, setIsBiometricSuccess] = useState(false);
  const [isBiometricEnrolled, setIsBiometricEnrolled] = useState(false);

  const [isBalanceVisible, setIsBalanceVisible] = useState(false);
  const [isPinDialogOpen, setIsPinDialogOpen] = useState(false);
  const [isForgotPinDialogOpen, setIsForgotPinDialogOpen] = useState(false);
  const [forgotPinEmail, setForgotPinEmail] = useState("");
  const [pinAction, setPinAction] = useState<"view_balance" | "view_card" | "set_pin" | "unlock_app" | "send_money" | "card_payment" | "payout" | "deposit" | null>(null);
  const [pinValue, setPinValue] = useState("");
  const [newPinValue, setNewPinValue] = useState("");
  const [confirmPinValue, setConfirmPinValue] = useState("");

  const [flippedCardIds, setFlippedCardIds] = useState<Set<string>>(new Set());
  const [showCardDetails, setShowCardDetails] = useState<Set<string>>(new Set());

  const [isTransferCountdownActive, setIsTransferCountdownActive] = useState(false);
  const [transferCountdown, setTransferCountdown] = useState(10);
  const [pendingAction, setPendingAction] = useState<{
    type: "send_money" | "payout" | "card_payment";
    amount: number;
    fee: number;
    recipientData?: UserData;
    recipientEmail?: string;
    merchant?: string;
    card?: any;
    payoutMethod?: string;
    payoutDetails?: string;
  } | null>(null);

  const calculateFee = (amount: number) => {
    if (amount >= 100 && amount <= 500) return 1.0;
    if (amount > 500 && amount <= 1000) return 1.5;
    if (amount > 1000 && amount <= 2400) return 2.5;
    if (amount > 2400) return 3.5;
    return 0;
  };

  const toggleFlip = (id: string) => {
    setFlippedCardIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleShowDetails = (id: string) => {
    if (!user || !userData) return;
    
    // If we are trying to show details, require security auth
    if (!showCardDetails.has(id)) {
      setBiometricTargetCardId(id);
      
      // If no PIN is set, prompt them to set one in Settings as per requirement
      if (!userData.pin) {
        toast.error("Security PIN Required", {
          description: "You must set a security PIN in Settings before viewing sensitive card details.",
          action: {
            label: "Go to Settings",
            onClick: () => setActiveTab("settings")
          },
        });
        return;
      }
      
      // Try biometrics if enrolled (preferred), otherwise open PIN dialog
      if (userData.credentialId) {
        handleBiometricAuth(id);
      } else {
        setPinAction("view_card");
        setIsPinDialogOpen(true);
      }
      return;
    }

    // If we are hiding, just toggle
    setShowCardDetails(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const handleToggleBalance = () => {
    if (!user || !userData) return;

    if (isBalanceVisible) {
      setIsBalanceVisible(false);
      return;
    }

    // Attempting to show balance
    if (!userData.pin && !userData.credentialId) {
       toast.error("Security Authentication Required", {
         description: "Please set a security PIN or link Biometrics in Settings to view your balance.",
         action: {
           label: "Go to Settings",
           onClick: () => setActiveTab("settings")
         },
       });
       return;
    }

    if (userData.credentialId) {
       handleBiometricAuth(null, "view_balance");
    } else if (userData.pin) {
       setPinAction("view_balance");
       setIsPinDialogOpen(true);
    }
  };

  // Helper to convert ArrayBuffer to Base64URL
  const bufferToBase64 = (buffer: ArrayBuffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
  };

  // Helper to convert Base64URL to ArrayBuffer
  const base64ToBuffer = (base64: string) => {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const base64Standard = (base64 + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');
    const binary = atob(base64Standard);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  };

  const handleEnrollBiometrics = async () => {
    if (!user || !userData) return;
    setIsBiometricScanning(true);
    
    try {
      if (!window.PublicKeyCredential) {
        throw new Error("Biometric security is not supported by your browser");
      }

      // Check for document-level feature policy if available
      const isPolicyEnabled = !(window.self !== window.top && 
                               (document as any).featurePolicy && 
                               !(document as any).featurePolicy.allowsFeature('publickey-credentials-create'));
      
      if (!isPolicyEnabled) {
        throw new Error("publickey-credentials-create feature not enabled by permissions policy");
      }

      const isAvailable = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (!isAvailable) {
        throw new Error("No biometric sensor found on this device");
      }

      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);

      const createOptions: PublicKeyCredentialCreationOptions = {
        challenge,
        rp: { name: "Chipa Cash", id: window.location.hostname },
        user: {
          id: new TextEncoder().encode(user.uid),
          name: user.email || "user",
          displayName: userData.displayName || "User"
        },
        pubKeyCredParams: [{ alg: -7, type: "public-key" }, { alg: -257, type: "public-key" }],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "preferred"
        },
        timeout: 60000
      };

      const credential = await navigator.credentials.create({ publicKey: createOptions }) as PublicKeyCredential;
      
      if (credential) {
        const credentialId = bufferToBase64(credential.rawId);
        
        // Save locally for biometric login screen
        localStorage.setItem("lastUserCredentialId", credentialId);
        localStorage.setItem("lastUserEmail", user.email || "");
        
        await setDoc(doc(db, "users", user.uid), { 
           credentialId, 
           authProvider: userData.authProvider || (user.providerData[0]?.providerId === 'google.com' ? 'google' : 'password')
        }, { merge: true });
        
        setIsBiometricSuccess(true);
        setIsBiometricEnrolled(true);
        toast.success(user.providerData[0]?.providerId === 'google.com' 
          ? "Biometrics linked to Google Account!" 
          : "Biometrics linked successfully!");
        
        // Finalize reveal if there was a target
        setTimeout(() => {
          if (biometricTargetCardId) {
            setShowCardDetails(prev => {
              const next = new Set(prev);
              next.add(biometricTargetCardId);
              return next;
            });
          }
          setIsBiometricDialogOpen(false);
          setBiometricTargetCardId(null);
        }, 1000);
      }
    } catch (error: any) {
      const errStr = error.message?.toLowerCase() || "";
      const isPermissionDenied = 
        errStr.includes("permissions policy") || 
        errStr.includes("publickey-credentials") ||
        errStr.includes("not enabled") ||
        errStr.includes("delegate") ||
        error.name === "SecurityError";

      if (!isPermissionDenied) {
        console.error("Enrollment error:", error);
      }

      if (isPermissionDenied) {
        toast.error("Biometrics Restricted in Preview", {
          description: "Browser security policies block fingerprint access in frames. Please open the app in a new tab or use PIN fallback.",
          duration: 10000,
          action: {
            label: "Open Full App",
            onClick: () => window.open(window.location.href, "_blank")
          }
        });
      } else {
        toast.error(error.message || "Failed to link biometrics");
      }
    } finally {
      setIsBiometricScanning(false);
    }
  };

  const handleBiometricAuth = async (cardId?: string | null, customAction?: string) => {
    if (!user || !userData) return;

    if (!userData.credentialId) {
      // If not enrolled, trigger enrollment instead
      handleEnrollBiometrics();
      return;
    }

    setIsBiometricScanning(true);
    setIsBiometricDialogOpen(true);
    setIsBiometricSuccess(false);
    try {
      if (!window.PublicKeyCredential) throw new Error("Biometrics not supported");

      // Check for document-level feature policy if available (some browsers support this to avoid the console error)
      const isPolicyEnabled = !(window.self !== window.top && 
                               (document as any).featurePolicy && 
                               !(document as any).featurePolicy.allowsFeature('publickey-credentials-get'));
      
      if (!isPolicyEnabled) {
        throw new Error("publickey-credentials-get feature not enabled by permissions policy");
      }

      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);

      const getOptions: PublicKeyCredentialRequestOptions = {
        challenge,
        allowCredentials: [{
          id: base64ToBuffer(userData.credentialId!),
          type: "public-key"
        }],
        userVerification: "required",
        timeout: 60000
      };

      const assertion = await navigator.credentials.get({ publicKey: getOptions }) as PublicKeyCredential;
      
      if (assertion) {
        setIsBiometricScanning(false);
        setIsBiometricSuccess(true);
        
        setTimeout(() => {
          if (customAction === "view_balance" || customAction === "unlock_app") {
            setIsBalanceVisible(true);
          }
          if (customAction === "unlock_app") {
            setIsAppLocked(false);
          } else if (customAction === "send_money") {
            handleSendMoney(true);
          } else if (customAction === "payout") {
            handleRequestPayout(true);
          } else if (customAction === "deposit") {
            handleDeposit(true);
          } else {
            // General verification success if needed
          }
          setIsBiometricDialogOpen(false);
          setBiometricTargetCardId(null);
          toast.success(customAction === "unlock_app" ? "App unlocked" : "Identity verified via Biometrics");
        }, 1000);
      }
    } catch (error: any) {
      const errStr = error.message?.toLowerCase() || "";
      const isPermissionDenied = 
        errStr.includes("permissions policy") || 
        errStr.includes("publickey-credentials") ||
        errStr.includes("not enabled") ||
        errStr.includes("delegate") ||
        error.name === "SecurityError";

      // Only log errors that aren't known environmental permission restrictions
      if (!isPermissionDenied) {
        console.error("Auth error:", error);
      }
      
      setIsBiometricDialogOpen(false);
      
      if (isPermissionDenied) {
        toast.error("Biometrics Restricted in Preview", {
          description: "Browser security blocks fingerprint access in iframes. Please open in a new tab or use your PIN.",
          duration: 10000,
          action: {
            label: "Open Full App",
            onClick: () => window.open(window.location.href, "_blank")
          }
        });
      } else if (error.name === "NotAllowedError") {
        toast.error("Verification cancelled");
      } else {
        toast.error("Biometric verification failed");
      }
      
      // Automatic fallback to PIN if available for all custom actions
      if (userData.pin) {
        const allowedPinActions = [
          "view_balance", 
          "unlock_app", 
          "view_card", 
          "send_money", 
          "card_payment", 
          "payout", 
          "deposit"
        ];
        
        if (customAction && allowedPinActions.includes(customAction)) {
           setPinAction(customAction);
        } else {
           setPinAction(customAction === "view_balance" ? "view_balance" : (customAction === "unlock_app" ? "unlock_app" : null));
        }
        setIsPinDialogOpen(true);
      }
    } finally {
      setIsBiometricScanning(false);
    }
  };

  const handlePinSubmit = () => {
    if (!userData?.pin || !pinValue) return;
    
    if (pinValue === userData.pin) {
      if (pinAction === "view_balance" || pinAction === "unlock_app") {
        setIsBalanceVisible(true);
      }
      
      if (pinAction === "unlock_app") {
        setIsAppLocked(false);
      } else if (pinAction === "send_money") {
        handleSendMoney(true);
      } else if (pinAction === "payout") {
        handleRequestPayout(true);
      } else if (pinAction === "deposit") {
        handleDeposit(true);
      }
      setIsPinDialogOpen(false);
      setPinValue("");
      setPinAction(null);
      toast.success("Identity verified via PIN");
    } else {
      toast.error("Invalid PIN. Please try again.");
      setPinValue("");
    }
  };

  const handleForgotPin = async () => {
    if (!user) return;
    
    // Check if email matches
    if (forgotPinEmail.trim().toLowerCase() !== user.email?.toLowerCase()) {
      toast.error("Incorrect email address", {
        description: "Please enter the email address associated with your Chipa Cash account."
      });
      return;
    }
    
    try {
      setIsLoading(true);
      const response = await fetch("/api/security/reset-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: user.uid, email: user.email })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to reset PIN");

      toast.success("Temporary PIN sent!", {
        description: "Please check your email for your new temporary security PIN."
      });
      setIsForgotPinDialogOpen(false);
      setIsPinDialogOpen(false);
      setForgotPinEmail("");
    } catch (error: any) {
      console.error("PIN reset error:", error);
      toast.error(error.message || "Failed to send reset email");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (user && userData) {
       if (userData.credentialId) {
         localStorage.setItem("lastUserCredentialId", userData.credentialId);
         localStorage.setItem("lastUserDisplayName", userData.displayName);
       }
    }
  }, [user, userData]);

  const handleBiometricLogin = async () => {
    const savedCredentialId = localStorage.getItem("lastUserCredentialId");
    
    if (!savedCredentialId) {
       toast.error("Biometrics not enrolled", {
         description: "Please log in with email and visit Settings to link your fingerprint.",
         action: {
           label: "OK",
           onClick: () => {}
         }
       });
       return;
    }

    setIsBiometricScanning(true);
    setIsBiometricDialogOpen(true);
    setIsBiometricSuccess(false);
    try {
      if (!window.PublicKeyCredential) throw new Error("Biometrics not supported");

      // Check for document-level feature policy
      const isPolicyEnabled = !(window.self !== window.top && 
                               (document as any).featurePolicy && 
                               !(document as any).featurePolicy.allowsFeature('publickey-credentials-get'));
      
      if (!isPolicyEnabled) {
        throw new Error("publickey-credentials-get feature not enabled by permissions policy");
      }

      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);

      const getOptions: PublicKeyCredentialRequestOptions = {
        challenge,
        allowCredentials: [{
          id: base64ToBuffer(savedCredentialId),
          type: "public-key"
        }],
        userVerification: "required",
        timeout: 60000
      };

      const assertion = await navigator.credentials.get({ publicKey: getOptions }) as PublicKeyCredential;
      
      if (assertion) {
        setIsBiometricScanning(false);
        setIsBiometricSuccess(true);
        
        setTimeout(async () => {
          // In a real app we'd verify the signed challenge on server
          // For this app, we'll simulate a successful login with the last known email
          const savedEmail = localStorage.getItem("lastUserEmail");
          if (savedEmail) {
             // We can't sign in without pass, so we'll just inform the user 
             // and maybe they should have stayed logged in.
             // Usually biometric login = unlocking an active session.
             // But here we'll simulate the "Logged In" state transition if UID is known.
             // Actually, the most realistic way is to prompt for password once or use persistent sessions.
             toast.success("Security verified. Please provide password for session renewal.");
             setEmail(savedEmail);
          }
          setIsBiometricDialogOpen(false);
          setIsAppLocked(false);
        }, 1000);
      }
    } catch (error: any) {
       const errStr = error.message?.toLowerCase() || "";
       const isPermissionDenied = 
         errStr.includes("permissions policy") || 
         errStr.includes("publickey-credentials") ||
         errStr.includes("not enabled") ||
         errStr.includes("delegate") ||
         error.name === "SecurityError";

       if (!isPermissionDenied) {
         console.error("Biometric Login failed", error);
       }

       setIsBiometricDialogOpen(false);

       if (isPermissionDenied) {
         toast.error("Biometrics Restricted in Preview", {
           description: "Browser security policies block fingerprint access in frames. Please open the app in a new tab or use PIN fallback.",
           duration: 10000,
           action: {
             label: "Open Full App",
             onClick: () => window.open(window.location.href, "_blank")
           }
         });
       } else {
         toast.error("Biometric verification failed");
       }
    } finally {
       setIsBiometricScanning(false);
    }
  };
  const handleUpdatePin = async () => {
    if (!user) return;
    if (newPinValue.length < 4) {
      toast.error("PIN must be at least 4 digits");
      return;
    }
    if (newPinValue !== confirmPinValue) {
      toast.error("PINs do not match");
      return;
    }

    try {
      setIsLoading(true);
      await setDoc(doc(db, "users", user.uid), { pin: newPinValue }, { merge: true });
      toast.success("Security PIN updated!");
      setNewPinValue("");
      setConfirmPinValue("");
    } catch (error) {
      toast.error("Failed to update PIN");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthLoading(false);
    });

    // Handle Stripe Redirects
    const params = new URLSearchParams(window.location.search);
    if (params.get("success")) {
      toast.success("Payment successful! Your funds will be available shortly.", {
        duration: 5000,
      });
      // Clear params from URL
      window.history.replaceState({}, "", window.location.pathname);
    }
    if (params.get("canceled")) {
      toast.error("Payment canceled.", {
        duration: 5000,
      });
      window.history.replaceState({}, "", window.location.pathname);
    }

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setUserData(null);
      setTransactions([]);
      return;
    }

    // Listen to User Data
    const userDocRef = doc(db, "users", user.uid);
    const unsubUser = onSnapshot(userDocRef, (docSnap) => {
      if (docSnap.exists()) {
        setUserData(docSnap.data() as UserData);
      } else {
        setUserData(null);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    });

    // Listen to Transactions (Incoming and Outgoing)
    const txQuery = query(
      collection(db, "transactions"),
      or(
        where("fromUid", "==", user.uid),
        where("toUid", "==", user.uid)
      ),
      orderBy("date", "desc")
    );

    const unsubTx = onSnapshot(txQuery, (snapshot) => {
      const txs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Transaction));
      setTransactions(txs);
      
      // Play sound on NEW inbound transaction
      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          const newTx = change.doc.data() as Transaction;
          const txDate = newTx.date?.toDate();
          const now = new Date();
          // If transaction happened in the last 15 seconds, play sound
          if (newTx.type === "in" && txDate && (now.getTime() - txDate.getTime() < 15000)) {
            playNotificationSound();
          }
        }
      });
    }, (error) => {
      if (error.message.includes("index")) {
        toast.error("Database index missing. Please check the console for the link to create it.");
      }
      console.warn("Transactions listener error:", error);
    });

    // Listen to Cards
    const cardsRef = collection(db, "users", user.uid, "cards");
    const unsubCards = onSnapshot(cardsRef, (snapshot) => {
      const loadedCards = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as CardData));
      setCards(loadedCards);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/cards`);
    });

    // Listen to Payouts
    const payoutsRef = collection(db, "users", user.uid, "payouts");
    const unsubPayouts = onSnapshot(payoutsRef, (snapshot) => {
      const loadedPayouts = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Payout));
      setPayouts(loadedPayouts);
    }, (error) => {
      console.warn("Payouts listener error:", error);
    });

    // Listen to Notifications
    const notificationsRef = collection(db, "users", user.uid, "notifications");
    const notificationsQuery = query(notificationsRef, orderBy("date", "desc"), limit(50));
    const unsubNotifications = onSnapshot(notificationsQuery, (snapshot) => {
      const loadedNotifications = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AppNotification));
      setNotifications(loadedNotifications);
    }, (error) => {
      console.warn("Notifications listener error:", error);
    });

    return () => {
      unsubUser();
      unsubTx();
      unsubCards();
      unsubPayouts();
      unsubNotifications();
    };
  }, [user]);

  const filteredPayouts = payouts.filter(payout => {
    if (payoutStatusFilter !== "all" && payout.status !== payoutStatusFilter) return false;
    
    // Date filter
    const payoutDate = payout.date?.toDate ? payout.date.toDate() : 
                      (payout.date?.seconds ? new Date(payout.date.seconds * 1000) : 
                       (payout.date instanceof Date ? payout.date : new Date(payout.date)));
    
    if (payoutDateStart) {
      const start = new Date(payoutDateStart);
      if (payoutDate < start) return false;
    }
    if (payoutDateEnd) {
      const end = new Date(payoutDateEnd);
      end.setHours(23, 59, 59, 999);
      if (payoutDate > end) return false;
    }
    
    return true;
  });

  const filteredTransactions = transactions.filter(tx => {
    const isIncoming = tx.toUid === user?.uid || (tx.type === 'in' && !tx.toUid);
    const type = isIncoming ? 'in' : 'out';

    if (txTypeFilter !== "all" && type !== txTypeFilter) return false;
    
    if (txSearchQuery) {
      const q = txSearchQuery.toLowerCase();
      return (
        tx.name.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q)
      );
    }
    
    return true;
  });

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const userCredential = await signInWithPopup(auth, provider);
      const newUser = userCredential.user;
      
      // Check if user doc exists, if not create it
      const userDocRef = doc(db, "users", newUser.uid);
      const userDoc = await getDoc(userDocRef);
      
      if (!userDoc.exists()) {
        await setDoc(userDocRef, {
          uid: newUser.uid,
          email: (newUser.email || "").toLowerCase(),
          displayName: newUser.displayName || "User",
          balance: 1000,
          createdAt: serverTimestamp(),
          authProvider: "google"
        });
        // Claim any pending transfers for new Google user
        claimPendingTransfers(newUser.uid, (newUser.email || "").toLowerCase());
      } else {
        // Ensure authProvider is updated
        await setDoc(userDocRef, { authProvider: "google" }, { merge: true });
      }
      toast.success("Signed in with Google!");
      // If biometrics/PIN enrolled, they stay locked by default (isAppLocked is true)
      // but we force a refresh of the lock state logic
      setIsAppLocked(true);
    } catch (error: any) {
      console.error("Google Auth error:", error);
      toast.error(error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const claimPendingTransfers = async (uid: string, email: string) => {
    try {
      const pendingRef = collection(db, "pending_transfers");
      const q = query(pendingRef, where("recipientEmail", "==", email.toLowerCase()), where("claimed", "==", false));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) return;

      let totalClaimed = 0;
      await runTransaction(db, async (transaction) => {
        const userRef = doc(db, "users", uid);
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) return;

        let balance = userSnap.data().balance || 0;

        for (const pendingDoc of querySnapshot.docs) {
          const data = pendingDoc.data();
          balance += data.amount;
          totalClaimed += data.amount;

          // Mark as claimed
          transaction.update(pendingDoc.ref, { claimed: true, claimedAt: serverTimestamp(), claimedByUid: uid });

          // Add transaction record for recipient
          const txRef = doc(collection(db, "transactions"));
          transaction.set(txRef, {
            uid: uid,
            type: "in",
            amount: data.amount,
            name: data.fromName || "Previous Transfer",
            fromName: data.fromName || "Previous Transfer",
            fromEmail: data.fromEmail || "unknown@chipa.cash",
            description: "Claimed Transfer",
            date: serverTimestamp(),
            status: "settled",
            fromUid: data.fromUid,
            toUid: uid,
            toName: userSnap.data()?.displayName,
            toEmail: userSnap.data()?.email
          });
        }

        transaction.update(userRef, { balance });
      });

      if (totalClaimed > 0) {
        toast.success(`You've claimed $${totalClaimed.toFixed(2)} in pending transfers!`, { duration: 5000 });
      }
    } catch (error) {
      console.error("Error claiming transfers:", error);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      if (authMode === "login") {
        await signInWithEmailAndPassword(auth, email, password);
        localStorage.setItem("lastUserEmail", email);
        toast.success("Welcome back!");
        setIsAppLocked(false);
      } else {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const newUser = userCredential.user;
        
        // Set display name in Auth
        await updateProfile(newUser, { displayName: displayName || "User" });
        
        // Initialize user doc in Firestore
        const userDocRef = doc(db, "users", newUser.uid);
        const urlParams = new URLSearchParams(window.location.search);
        const refCode = urlParams.get('ref');

        try {
          await setDoc(userDocRef, {
            uid: newUser.uid,
            email: (newUser.email || "").toLowerCase(),
            displayName: displayName || "User",
            balance: 1000, // Starting bonus
            createdAt: serverTimestamp(),
            authProvider: "password",
            referredBy: refCode || null,
            referralClaimed: false
          });
          toast.success("Account created successfully!");
          // Claim any pending transfers
          claimPendingTransfers(newUser.uid, (newUser.email || "").toLowerCase());
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${newUser.uid}`);
        }
      }
    } catch (error: any) {
      console.error("Auth error:", error);
      let message = error.message;
      if (error.code === 'auth/operation-not-allowed') {
        message = "Email/Password sign-in is not enabled in the Firebase Console. Please go to Authentication > Sign-in method and enable it.";
      } else if (error.code === 'auth/email-already-in-use') {
        message = "This email is already registered. Please sign in instead.";
      } else if (error.code === 'auth/invalid-credential') {
        message = "Invalid email or password. Please try again.";
      } else if (error.code === 'auth/weak-password') {
        message = "Password should be at least 6 characters.";
      }
      toast.error(message, { duration: 6000 });
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email) {
      toast.error("Please enter your email first");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      toast.success("Password reset email sent!");
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const handleSignOut = () => {
    signOut(auth);
    toast.info("Signed out");
  };

  const playNotificationSound = () => {
    try {
      const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3");
      audio.volume = 0.5;
      audio.play().catch(() => {}); // Catch silent block
    } catch (err) {
      console.error("Audio error:", err);
    }
  };

  const handleRequestPayout = async (isVerified = false) => {
    if (!isVerified) {
      if (userData?.credentialId) {
        handleBiometricAuth(null, "payout");
        return;
      } else if (userData?.pin) {
        setPinAction("payout");
        setIsPinDialogOpen(true);
        return;
      }
    }

    if (!user || !userData) return;
    
    const amount = parseFloat(payoutAmount);
    if (isNaN(amount) || amount < 10) {
      toast.error("Minimum payout is $10.00");
      return;
    }

    const fee = calculateFee(amount);
    const totalToDeduct = amount + fee;

    if (userData.balance < totalToDeduct) {
      toast.error(`Insufficient balance for $${amount.toFixed(2)} payout and $${fee.toFixed(2)} fee.`);
      return;
    }

    if (!payoutDetails.trim()) {
      toast.error(`Please provide your ${payoutMethod === 'stripe' ? 'Stripe ID' : 'account details'}`);
      return;
    }

    // Start countdown for Payout
    setPendingAction({ 
      type: "payout", 
      amount, 
      fee, 
      payoutMethod, 
      payoutDetails 
    });
    setIsTransferCountdownActive(true);
    setTransferCountdown(10);
  };

  const handleCopyTxId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
    toast.success("Transaction ID copied!");
  };

  const handleDeposit = async (isVerified = false) => {
    if (!isVerified) {
      if (userData?.credentialId) {
        handleBiometricAuth(null, "deposit");
        return;
      } else if (userData?.pin) {
        setPinAction("deposit");
        setIsPinDialogOpen(true);
        return;
      }
    }

    const amount = parseFloat(depositAmount);
    if (isNaN(amount) || amount < 0.5) {
      toast.error("Minimum deposit is $0.50");
      return;
    }

    if ((depositMethod === "mpesa" || depositMethod === "airtel") && !phoneNumber) {
      toast.error("Please enter your phone number");
      return;
    }

    setIsLoading(true);
    try {
      if (depositMethod === "stripe") {
        const response = await axios.post("/api/create-checkout-session", {
          amount,
          uid: user?.uid,
        });

        if (response.data.url) {
          window.location.href = response.data.url;
        } else {
          throw new Error("Failed to create checkout session");
        }
      } else if (depositMethod === "mpesa" || depositMethod === "airtel") {
        // Use unified FlowCash STK Push
        const response = await axios.post("/api/flowcash-stk-push", {
          amount,
          phoneNumber,
          uid: user?.uid,
          network: depositMethod.toUpperCase() // MPESA or AIRTEL
        });

        // Common success indicators in aggregator APIs
        if (response.data.status === "success" || response.data.status === "0" || response.data.status === "pending" || response.data.ResponseCode === "0") {
          toast.success(`${depositMethod === 'mpesa' ? 'M-Pesa' : 'Airtel'} STK Push sent! Please check your phone.`);
          setIsDepositDialogOpen(false);
        } else {
          throw new Error(response.data.message || response.data.CustomerMessage || "Failed to initiate push");
        }
      }
    } catch (error: any) {
      console.error("Deposit error:", error);
      toast.error(error.response?.data?.error || error.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isTransferCountdownActive && transferCountdown > 0) {
      interval = setInterval(() => {
        setTransferCountdown((prev) => prev - 1);
      }, 1000);
    } else if (isTransferCountdownActive && transferCountdown === 0) {
      executePendingAction();
    }
    return () => clearInterval(interval);
  }, [isTransferCountdownActive, transferCountdown]);

  const executePendingAction = async () => {
    if (!pendingAction || !user || !userData) return;
    
    setIsLoading(true);
    setIsProcessingTransaction(true);
    setIsTransferCountdownActive(false);
    
    const { type, amount, fee, recipientData, recipientEmail, merchant, card, payoutMethod, payoutDetails } = pendingAction;
    const totalToDeduct = amount + fee;

    try {
      const platformEmail = "dibakarim307@gmail.com";
      const usersRef = collection(db, "users");
      const q = query(usersRef, where("email", "==", platformEmail.toLowerCase()));
      const platformSnap = await getDocs(q);
      const platformDoc = !platformSnap.empty ? platformSnap.docs[0] : null;

      if (type === "send_money" && recipientData) {
        await runTransaction(db, async (transaction) => {
          const senderRef = doc(db, "users", user.uid);
          
          // ALL READS FIRST
          const senderDoc = await transaction.get(senderRef);
          if (!senderDoc.exists()) throw new Error("Sender profile not found");
          
          let recipientDocSnap = null;
          let recipientRef = null;
          if (recipientData) {
            recipientRef = doc(db, "users", recipientData.uid);
            recipientDocSnap = await transaction.get(recipientRef);
            if (!recipientDocSnap.exists()) throw new Error("Recipient profile not found");
          }

          let platformDocInside = null;
          let platformRef = null;
          if (platformDoc && fee > 0) {
            platformRef = doc(db, "users", platformDoc.id);
            // If the platform user is the sender or recipient, we've already read it!
            if (platformRef.id === senderRef.id) {
              platformDocInside = senderDoc;
            } else if (recipientRef && platformRef.id === recipientRef.id) {
              platformDocInside = recipientDocSnap;
            } else {
              platformDocInside = await transaction.get(platformRef);
            }
          }
          
          // VALIDATION
          const currentSenderBalance = senderDoc.data().balance || 0;
          if (currentSenderBalance < totalToDeduct) throw new Error("Insufficient funds for transfer and fee");

          // ALL WRITES SECOND
          const newSenderBalance = currentSenderBalance - totalToDeduct;
          transaction.update(senderRef, { balance: newSenderBalance });

          if (recipientData && recipientRef && recipientDocSnap) {
            const currentRecipientBalance = recipientDocSnap.data().balance || 0;
            // IMPORTANT: If recipient is sender, use the new balance! (Though self-send is blocked)
            const recipientFinalBalance = (recipientRef.id === senderRef.id ? newSenderBalance : currentRecipientBalance) + amount;
            transaction.update(recipientRef, { balance: recipientFinalBalance });

            const txRef = doc(collection(db, "transactions"));
            transaction.set(txRef, {
              type: "out",
              amount: amount,
              fee: fee,
              name: recipientData.displayName,
              description: "Chipa-to-Chipa Transfer",
              date: serverTimestamp(),
              status: "settled",
              fromUid: user.uid,
              fromName: userData.displayName,
              fromEmail: userData.email,
              toUid: recipientData.uid,
              toName: recipientData.displayName,
              toEmail: recipientData.email
            });

            // Notification for Recipient
            const recipientNotifRef = doc(collection(db, "users", recipientData.uid, "notifications"));
            transaction.set(recipientNotifRef, {
              title: "Money Received!",
              message: `You received $${amount.toFixed(2)} from ${userData.displayName}.`,
              type: "success",
              read: false,
              date: serverTimestamp()
            });
          }

          if (platformRef && platformDocInside && fee > 0) {
            // Calculate current platform balance taking into account previous updates in this transaction
            let currentPlatformBalance = platformDocInside.data().balance || 0;
            
            // If platform is sender, they already had totalToDeduct removed
            if (platformRef.id === senderRef.id) {
              currentPlatformBalance = newSenderBalance;
            } else if (recipientRef && platformRef.id === recipientRef.id && recipientDocSnap) {
              // If platform is recipient, they already had 'amount' added
              currentPlatformBalance = (recipientDocSnap.data().balance || 0) + amount;
            }

            transaction.update(platformRef, { balance: currentPlatformBalance + fee });

            const feeTxRef = doc(collection(db, "transactions"));
            transaction.set(feeTxRef, {
              type: "in",
              amount: fee,
              name: "Platform Fee",
              fromName: userData.displayName,
              fromEmail: userData.email,
              description: `Transaction fee from ${userData.displayName}`,
              date: serverTimestamp(),
              status: "settled",
              fromUid: user.uid,
              toUid: platformRef.id,
              toName: platformDocInside.data()?.displayName || "Platform",
              toEmail: platformEmail
            });
          }

          // Notification for Sender
          const senderNotifRef = doc(collection(db, "users", user.uid, "notifications"));
          transaction.set(senderNotifRef, {
            title: "Transfer Sent",
            message: `You sent $${amount.toFixed(2)} to ${recipientData?.displayName}.`,
            type: "info",
            read: false,
            date: serverTimestamp()
          });
        });
        
        if (recipientData) {
          fetch("/api/security/send-transfer-notif", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              amount: amount,
              senderName: userData.displayName,
              recipientEmail: recipientData.email,
              recipientName: recipientData.displayName
            })
          }).catch(err => console.error("Transfer notification failed:", err));
          toast.success(`Successfully sent $${amount.toFixed(2)} to ${recipientData.displayName}`);
        }
      } else if (type === "payout" && payoutMethod && payoutDetails) {
        const payoutsRef = collection(db, "users", user.uid, "payouts");
        
        await runTransaction(db, async (transaction) => {
          const userRef = doc(db, "users", user.uid);
          const userSnap = await transaction.get(userRef);
          if (!userSnap.exists()) throw new Error("User not found");

          let platformDocInside = null;
          let platformRef = null;
          if (platformDoc && fee > 0) {
            platformRef = doc(db, "users", platformDoc.id);
            if (platformRef.id === userRef.id) {
              platformDocInside = userSnap;
            } else {
              platformDocInside = await transaction.get(platformRef);
            }
          }
          
          const currentBalance = userSnap.data().balance || 0;
          if (currentBalance < totalToDeduct) throw new Error("Insufficient balance for payout and fee");

          const newUserBalance = currentBalance - totalToDeduct;
          transaction.update(userRef, {
            balance: newUserBalance
          });

          if (platformRef && platformDocInside && fee > 0) {
            let currentPlatformBalance = platformDocInside.data().balance || 0;
            if (platformRef.id === userRef.id) {
              currentPlatformBalance = newUserBalance;
            }
            transaction.update(platformRef, {
              balance: currentPlatformBalance + fee
            });
          }

          const payoutDocRef = doc(payoutsRef);
          transaction.set(payoutDocRef, {
            amount: amount,
            fee: fee,
            status: "pending",
            date: serverTimestamp(),
            method: payoutMethod,
            details: payoutDetails,
            recipient: user.email
          });

          const txRef = doc(collection(db, "transactions"));
          const methodName = payoutMethod === 'stripe' ? 'Stripe Account' : 
                            payoutMethod === 'linkpay' ? 'Link Pay' :
                            payoutMethod === 'mpesa' ? 'M-Pesa' : 
                            payoutMethod === 'airtel' ? 'Airtel Money' : 
                            payoutMethod.charAt(0).toUpperCase() + payoutMethod.slice(1);

          transaction.set(txRef, {
            type: "out",
            amount: amount,
            fee: fee,
            name: `${methodName} Withdrawal`,
            description: `Withdrawal via ${methodName} (${payoutDetails})`,
            date: serverTimestamp(),
            status: "pending",
            fromUid: user.uid,
            fromName: userData.displayName,
            fromEmail: userData.email,
          });

          // Notification for Payout
          const payoutNotifRef = doc(collection(db, "users", user.uid, "notifications"));
          transaction.set(payoutNotifRef, {
            title: "Withdrawal Requested",
            message: `Your $${amount.toFixed(2)} withdrawal via ${methodName} is being processed.`,
            type: "info",
            read: false,
            date: serverTimestamp()
          });

          if (platformDoc && fee > 0) {
            const platformRef = doc(db, "users", platformDoc.id);
            transaction.update(platformRef, {
              balance: (platformDoc.data().balance || 0) + fee
            });
          }
        });
        
        toast.success(`$${amount.toFixed(2)} withdrawal request submitted!`);
        setIsPayoutDialogOpen(false);
        setPayoutAmount("");
        setPayoutDetails("");
      }

      setPendingAction(null);
      setTransferCountdown(10);
    } catch (error: any) {
      console.error("Action execution error:", error);
      handleFirestoreError(error, OperationType.WRITE, `transactions/${type}`);
      setPendingAction(null);
      setTransferCountdown(10);
    } finally {
      setIsLoading(false);
      setIsProcessingTransaction(false);
    }
  };

  const cancelPendingAction = () => {
    setIsTransferCountdownActive(false);
    setTransferCountdown(10);
    setPendingAction(null);
    toast.info("Transaction cancelled");
  };

  const handleSendMoney = async (isVerified = false) => {
    const amount = parseFloat(sendAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    const fee = calculateFee(amount);
    const totalToDeduct = amount + fee;

    if (!userData || totalToDeduct > userData.balance) {
      toast.error(`Insufficient balance. $${amount.toFixed(2)} + $${fee.toFixed(2)} fee = $${totalToDeduct.toFixed(2)} total required.`);
      return;
    }

    if (!isVerified) {
      if (userData?.credentialId) {
        handleBiometricAuth(null, "send_money");
        return;
      } else if (userData?.pin) {
        setPinAction("send_money");
        setIsPinDialogOpen(true);
        return;
      }
    }

    setIsLoading(true);
    try {
      const emailLower = recipientEmail.trim().toLowerCase();
      const usersRef = collection(db, "users");
      const q = query(usersRef, where("email", "==", emailLower));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) {
        setIsLoading(false);
        toast.error("Recipient not found", {
          description: "Money can only be sent to users with an existing Chipa Cash account."
        });
        return;
      }

      const recipientDoc = querySnapshot.docs[0];
      const recipientData = recipientDoc.data() as UserData;

      if (recipientData.uid === user?.uid) {
        toast.error("You cannot send money to yourself");
        setIsLoading(false);
        return;
      }

      setPendingAction({ type: "send_money", amount, recipientData, fee });
      setIsTransferCountdownActive(true);
      setTransferCountdown(10);
      setIsSendDialogOpen(false);
      
    } catch (error: any) {
      console.error("Transfer lookup error:", error);
      toast.error("Failed to process request");
    } finally {
      setIsLoading(false);
    }
  };

  if (isAuthLoading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary" size={48} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen w-full bg-background flex items-center justify-center p-4 font-sans pattern-bg">
        <Toaster position="top-right" />
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md"
        >
          <Card className="rounded-[40px] border-none lg-card-shadow bg-white overflow-hidden p-0">
            <div className="bg-primary p-10 text-white flex flex-col items-center gap-6 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="w-20 h-20 bg-white/20 rounded-[32px] flex items-center justify-center backdrop-blur-md shadow-inner">
                <Wallet size={40} />
              </div>
              <div className="text-center relative z-10">
                <h1 className="text-3xl font-black tracking-tight">Chipa Cash</h1>
                <p className="text-white/60 text-[10px] uppercase tracking-[0.3em] font-bold mt-2">Personal Digital Bank</p>
              </div>
            </div>
            <CardContent className="p-10">
              <form onSubmit={handleAuth} className="space-y-6">
                {authMode === "register" && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-text-muted uppercase tracking-widest px-1">Full Name</label>
                    <div className="relative group">
                      <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-primary transition-colors" size={18} />
                      <Input 
                        placeholder="e.g. Jane Doe" 
                        className="h-14 pl-12 rounded-2xl border-border bg-background/50 focus:bg-white focus:ring-4 focus:ring-primary/5 transition-all font-bold" 
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-text-muted uppercase tracking-widest px-1">Email Address</label>
                  <div className="relative group">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-primary transition-colors" size={18} />
                    <Input 
                      type="email" 
                      placeholder="name@example.com" 
                      className="h-14 pl-12 rounded-2xl border-border bg-background/50 focus:bg-white focus:ring-4 focus:ring-primary/5 transition-all font-bold" 
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center px-1">
                    <label className="text-[10px] font-black text-text-muted uppercase tracking-widest">Password</label>
                    {authMode === "login" && (
                      <button type="button" onClick={handleResetPassword} className="text-[10px] font-black text-primary uppercase tracking-widest hover:underline">Forgot?</button>
                    )}
                  </div>
                  <div className="relative group">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted group-focus-within:text-primary transition-colors" size={18} />
                    <Input 
                      type="password" 
                      placeholder="••••••••" 
                      className="h-14 pl-12 rounded-2xl border-border bg-background/50 focus:bg-white focus:ring-4 focus:ring-primary/5 transition-all font-bold" 
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>
                
                <div className="pt-2 flex flex-col gap-4">
                  <Button type="submit" className="w-full h-16 bg-primary hover:bg-primary/90 text-white rounded-2xl font-black text-lg shadow-lg shadow-primary/20 transition-all flex items-center justify-center gap-3" disabled={isLoading}>
                    {isLoading ? <Loader2 className="animate-spin" /> : (authMode === "login" ? "Sign In" : "Create Account")}
                  </Button>

                  {authMode === "login" && (
                    <Button 
                      type="button" 
                      variant="outline" 
                      className="w-full h-16 border-border rounded-2xl font-black text-sm uppercase tracking-widest text-text-main hover:bg-background transition-all flex items-center justify-center gap-3"
                      onClick={handleBiometricLogin}
                    >
                      <Fingerprint size={20} className="text-primary" />
                      Biometric Login
                    </Button>
                  )}
                </div>

                <div className="relative py-4">
                  <div className="absolute inset-0 flex items-center">
                    <Separator className="w-full opacity-50" />
                  </div>
                  <div className="relative flex justify-center text-[10px] font-black uppercase tracking-[0.2em]">
                    <span className="bg-white px-4 text-text-muted">Social Connect</span>
                  </div>
                </div>

                <Button 
                  type="button" 
                  variant="outline" 
                  className="w-full h-14 rounded-2xl font-bold border-border group overflow-hidden" 
                  onClick={handleGoogleSignIn}
                  disabled={isLoading}
                >
                  <div className="absolute inset-0 bg-primary/0 group-hover:bg-primary/5 transition-colors" />
                  <svg className="mr-3 h-5 w-5 relative z-10" aria-hidden="true" focusable="false" data-prefix="fab" data-icon="google" role="img" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 488 512"><path fill="#4285F4" d="M488 261.8C488 403.3 391.1 504 248 504 110.8 504 0 393.2 0 256S110.8 8 248 8c66.8 0 123 24.5 166.3 64.9l-67.5 64.9C258.5 52.6 94.3 116.6 94.3 256c0 86.5 69.1 156.6 153.7 156.6 98.2 0 135-70.4 140.8-106.9H248v-85.3h236.1c2.3 12.7 3.9 24.9 3.9 41.4z"></path></svg>
                  <span className="relative z-10">Continue with Google</span>
                </Button>
              </form>

              <div className="mt-8 text-center">
                <button 
                  onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}
                  className="text-xs font-bold text-text-muted hover:text-primary transition-colors flex items-center justify-center gap-2 mx-auto"
                >
                   {authMode === "login" ? "New to Chipa? Create account" : "Already have an account? Sign in"}
                   <ArrowRight size={14} />
                </button>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  // App Lock View
  if (isAppLocked && (userData?.credentialId || userData?.pin)) {
    return (
      <div className="min-h-screen w-full bg-background flex items-center justify-center p-4 font-sans pattern-bg">
        <Toaster position="top-right" />
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-sm text-center"
        >
          <div className="mb-12">
             <div className="w-24 h-24 bg-primary rounded-[32px] mx-auto flex items-center justify-center text-white card-shadow mb-6 relative">
                <Lock size={40} />
                {userData.authProvider === "google" && (
                   <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-lg border-2 border-primary/10">
                      <svg className="h-5 w-5" viewBox="0 0 48 48"><path fill="#fbc02d" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.954 4 4 12.954 4 24s8.954 20 20 20 20-8.954 20-20c0-1.339-.123-2.648-.389-3.917z"/><path fill="#e53935" d="m6.306 14.691 6.571 4.819c1.778-4.402 6.084-7.51 11.123-7.51 3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4c-7.319 0-13.788 3.917-17.694 9.691z"/><path fill="#4caf50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C10.042 38.98 16.513 44 24 44z"/><path fill="#1565c0" d="M43.611 20.083A23.834 23.834 0 0 1 44 24c0 1.259-.101 2.492-.294 3.692l-8.473-1.631c.491-1.32.767-2.748.767-4.243 0-1.286-.201-2.524-.573-3.685l8.191-2.05z"/></svg>
                   </div>
                )}
             </div>
             <h1 className="text-2xl font-black tracking-tight mb-2">Chipa Cash Locked</h1>
             <p className="text-text-muted font-medium mb-1.5 truncate max-w-[200px] mx-auto">Welcome back, {userData.displayName}</p>
             <p className="text-[10px] text-text-muted uppercase tracking-[0.2em] font-black opacity-50 flex items-center justify-center gap-2">
                <ShieldCheck size={12} className="text-success" />
                {userData.authProvider === "google" ? "Google Account Protected" : "Secure Account Access"}
             </p>
          </div>

          <div className="flex flex-col gap-4 px-8">
            <Button 
              onClick={() => handleBiometricAuth(null, "unlock_app")}
              className="h-20 rounded-[24px] bg-primary hover:bg-primary/90 text-white font-black text-lg gap-4 shadow-xl shadow-primary/20 group transition-all active:scale-[0.98]"
            >
              <Fingerprint size={28} className="group-active:scale-95 transition-transform" />
              Unlock App
            </Button>
            
            {userData.pin && (
              <Button 
                variant="outline"
                onClick={() => {
                  setPinAction("unlock_app");
                  setIsPinDialogOpen(true);
                }}
                className="h-14 rounded-2xl border-none bg-white font-bold text-text-muted hover:bg-white/80 transition-all card-shadow"
              >
                Use Security PIN
              </Button>
            )}

            <Button 
              variant="ghost" 
              onClick={handleSignOut}
              className="mt-6 text-[10px] font-black text-destructive/40 hover:text-destructive hover:bg-destructive/5 rounded-xl uppercase tracking-widest"
            >
              Log out of account
            </Button>
          </div>
        </motion.div>

        {/* Biometric Verification Dialog for Lock Screen */}
        <Dialog open={isBiometricDialogOpen} onOpenChange={(open) => {
           if (!open) setIsBiometricDialogOpen(false);
        }}>
          <DialogContent className="sm:max-w-[400px] rounded-[40px] p-0 border-none overflow-hidden bg-background">
            <div className="p-10 text-center">
              <div className="mb-8 relative flex justify-center">
                <div className={`w-20 h-20 rounded-[32px] bg-white lg-card-shadow flex items-center justify-center transition-all duration-500 ${isBiometricSuccess ? 'text-success' : 'text-primary'}`}>
                  {isBiometricSuccess ? <Check size={32} /> : <Fingerprint size={32} />}
                </div>
                {isBiometricScanning && (
                  <motion.div 
                    animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.6, 0.3] }}
                    transition={{ repeat: Infinity, duration: 2 }}
                    className="absolute inset-0 w-20 h-20 rounded-[32px] bg-primary/20 blur-xl mx-auto -z-10"
                  />
                )}
              </div>

              <h2 className="text-2xl font-black tracking-tight mb-2">Biometric Security</h2>
              <p className="text-text-muted text-sm leading-relaxed mb-10 max-w-[280px] mx-auto font-medium">Use your fingerprint or face scan to verify your identity.</p>

              <div className="flex flex-col gap-3">
                <Button 
                  onClick={() => handleBiometricAuth(null, "unlock_app")}
                  disabled={isBiometricScanning}
                  className="w-full h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black text-lg shadow-lg shadow-primary/20 transition-all flex items-center justify-center gap-3"
                >
                  {isBiometricScanning ? <Loader2 className="animate-spin" /> : "Verify Biometrics"}
                </Button>
                <Button 
                  variant="ghost"
                  onClick={() => setIsBiometricDialogOpen(false)}
                  className="w-full h-12 rounded-xl text-text-muted font-bold"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* PIN Verification Dialog same logic */}
        <Dialog open={isPinDialogOpen} onOpenChange={setIsPinDialogOpen}>
          <DialogContent className="sm:max-w-[400px] rounded-[40px] p-0 border-none overflow-hidden bg-background">
            <div className="p-10 text-center">
              <div className="mb-8 flex justify-center">
                <div className="w-20 h-20 rounded-[32px] bg-white lg-card-shadow flex items-center justify-center text-primary">
                  <Lock size={32} />
                </div>
              </div>

              <h2 className="text-2xl font-black tracking-tight mb-2">Security PIN</h2>
              <p className="text-text-muted text-sm leading-relaxed mb-8 max-w-[280px] mx-auto font-medium">
                Enter your 4-digit security PIN to verify your identity.
              </p>

              <div className="flex justify-center gap-3 mb-10">
                <Input 
                  type="password"
                  maxLength={4}
                  value={pinValue}
                  onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ''))}
                  className="w-48 h-16 text-center text-3xl font-black tracking-[0.5em] rounded-2xl border-border bg-white focus:ring-4 focus:ring-primary/5"
                  autoFocus
                />
              </div>

              <div className="flex flex-col gap-3">
                <Button 
                  onClick={handlePinSubmit}
                  disabled={pinValue.length < 4 || isLoading}
                  className="w-full h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black text-lg shadow-lg shadow-primary/20 transition-all"
                >
                  {isLoading ? <Loader2 className="animate-spin" /> : "Verify PIN"}
                </Button>
                
                <button 
                  type="button"
                  onClick={() => setIsForgotPinDialogOpen(true)}
                  disabled={isLoading}
                  className="text-[10px] font-black text-primary hover:underline uppercase tracking-widest mt-2 mb-4"
                >
                  Forgot Security PIN?
                </button>

                <Button 
                  variant="ghost"
                  onClick={() => {
                    setIsPinDialogOpen(false);
                    setPinValue("");
                    setPinAction(null);
                  }}
                  className="w-full h-12 rounded-xl text-text-muted font-bold"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden font-sans flex-col lg:flex-row">
      <Toaster position="top-right" />
      
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between p-4 border-b border-border bg-sidebar shrink-0">
        <div className="flex items-center gap-2 text-primary font-extrabold text-lg">
          <Wallet size={20} /> Chipa Cash
        </div>
        <Button variant="ghost" size="icon-sm" onClick={() => setIsMobileMenuOpen(true)}>
          <Menu size={24} />
        </Button>
      </header>

      {/* Mobile Sidebar Overlay */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/50 z-40 lg:hidden"
            />
            <motion.aside 
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              className="fixed inset-y-0 left-0 w-64 bg-sidebar z-50 p-8 flex flex-col gap-12 lg:hidden"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-primary font-extrabold text-xl">
                  <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center text-white">
                    <Wallet size={18} />
                  </div>
                  Chipa Cash
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => setIsMobileMenuOpen(false)}>
                  <Plus className="rotate-45" size={20} />
                </Button>
              </div>

              <nav className="flex flex-col gap-2 flex-1">
                <NavItem 
                  icon={<LayoutDashboard size={18} />} 
                  label="Dashboard" 
                  active={activeTab === "dashboard"} 
                  onClick={() => { setActiveTab("dashboard"); setIsMobileMenuOpen(false); }}
                />
                <NavItem 
                  icon={<Wallet size={18} />} 
                  label="Wallet" 
                  active={activeTab === "wallet"}
                  onClick={() => { setActiveTab("wallet"); setIsMobileMenuOpen(false); }}
                />
                <NavItem 
                  icon={<CreditCard size={18} />} 
                  label="Cards" 
                  active={activeTab === "cards"}
                  onClick={() => { setActiveTab("cards"); setIsMobileMenuOpen(false); }}
                />
                <NavItem icon={<History size={18} />} label="Transactions" />
                <NavItem 
                  icon={<ArrowUpRight size={18} />} 
                  label="Payouts" 
                  active={activeTab === "payouts"}
                  onClick={() => { setActiveTab("payouts"); setIsMobileMenuOpen(false); }}
                />
                <NavItem 
                  icon={<Bell size={18} />} 
                  label="Notifications" 
                  active={activeTab === "notifications"}
                  onClick={() => { setActiveTab("notifications"); setIsMobileMenuOpen(false); }}
                />
                <NavItem 
                  icon={<Settings size={18} />} 
                  label="Settings" 
                  active={activeTab === "settings"}
                  onClick={() => { setActiveTab("settings"); setIsMobileMenuOpen(false); }}
                />
              </nav>

          <div className="mt-auto pt-6 border-t border-border space-y-4">
            {userData && (
              <div 
                className="bg-background/50 p-4 rounded-2xl border border-border cursor-pointer group hover:border-primary/30 transition-all"
                onClick={handleToggleBalance}
              >
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">Balance</p>
                  {isBalanceVisible ? <EyeOff size={12} className="text-text-muted" /> : <Eye size={12} className="text-text-muted" />}
                </div>
                <p className="font-bold text-sm tracking-tight text-text-main group-hover:text-primary transition-colors">
                  {isBalanceVisible ? `$${userData.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : "$ ••••"}
                </p>
              </div>
            )}
            <Button variant="ghost" onClick={handleSignOut} className="w-full justify-start text-text-muted hover:text-destructive hover:bg-destructive/10 rounded-xl">
              <LogOut size={18} className="mr-3" /> Sign Out
            </Button>
          </div>
        </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex w-64 bg-sidebar border-r border-border p-8 flex flex-col gap-12 shrink-0">
        <div className="flex items-center gap-3 text-primary font-extrabold text-xl">
          <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center text-white">
            <Wallet size={18} />
          </div>
          Chipa Cash
        </div>

        <nav className="flex flex-col gap-2 flex-1">
          <NavItem 
            icon={<LayoutDashboard size={18} />} 
            label="Dashboard" 
            active={activeTab === "dashboard"} 
            onClick={() => setActiveTab("dashboard")}
          />
          <NavItem 
            icon={<Wallet size={18} />} 
            label="Wallet" 
            active={activeTab === "wallet"}
            onClick={() => setActiveTab("wallet")}
          />
          <NavItem 
            icon={<CreditCard size={18} />} 
            label="Cards" 
            active={activeTab === "cards"}
            onClick={() => setActiveTab("cards")}
          />
          <NavItem icon={<History size={18} />} label="Transactions" />
          <NavItem 
            icon={<ArrowUpRight size={18} />} 
            label="Payouts" 
            active={activeTab === "payouts"}
            onClick={() => setActiveTab("payouts")}
          />
          <NavItem 
            icon={<Bell size={18} />} 
            label="Notifications" 
            active={activeTab === "notifications"}
            onClick={() => setActiveTab("notifications")}
          />
          <NavItem 
            icon={<Settings size={18} />} 
            label="Settings" 
            active={activeTab === "settings"}
            onClick={() => setActiveTab("settings")}
          />
        </nav>

        <div className="mt-auto pt-6 border-t border-border space-y-4">
          {userData && (
            <div 
              className="bg-background/50 p-4 rounded-2xl border border-border cursor-pointer group hover:border-primary/30 transition-all"
              onClick={handleToggleBalance}
            >
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">Balance</p>
                {isBalanceVisible ? <EyeOff size={12} className="text-text-muted" /> : <Eye size={12} className="text-text-muted" />}
              </div>
              <p className="font-bold text-sm tracking-tight text-text-main group-hover:text-primary transition-colors">
                {isBalanceVisible ? `$${userData.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : "$ ••••"}
              </p>
            </div>
          )}
          <Button variant="ghost" onClick={handleSignOut} className="w-full justify-start text-text-muted hover:text-destructive hover:bg-destructive/10 rounded-xl">
            <LogOut size={18} className="mr-3" /> Sign Out
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 lg:p-10 flex flex-col gap-6 lg:gap-8 overflow-y-auto">
        <AnimatePresence mode="wait">
          {activeTab === "dashboard" && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col gap-8"
            >
            <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h1 className="text-xl lg:text-2xl font-bold">Hello, {userData?.displayName || "Chipa"}!</h1>
                <p className="text-text-muted text-sm">Overview for {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
              </div>
              <div className="flex items-center gap-4 w-full sm:w-auto">
                <Dialog open={isSendDialogOpen} onOpenChange={setIsSendDialogOpen}>
                  <DialogTrigger
                    render={
                      <Button className="bg-primary hover:bg-primary/90 rounded-xl px-6 py-6 font-semibold flex-1 sm:flex-none">
                        <Send className="mr-2 h-4 w-4" /> Send Money
                      </Button>
                    }
                  />
                  <DialogContent className="sm:max-w-[425px] rounded-3xl">
                    <DialogHeader>
                      <DialogTitle>Send Money</DialogTitle>
                      <DialogDescription>
                        Transfer funds instantly via email to any existing Chipa Cash user.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      <div className="grid gap-2">
                        <label htmlFor="recipient" className="text-sm font-medium">Recipient Email</label>
                        <Input 
                          id="recipient" 
                          placeholder="jane@example.com" 
                          value={recipientEmail}
                          onChange={(e) => setRecipientEmail(e.target.value)}
                          className="rounded-xl border-border"
                        />
                      </div>
                      <div className="grid gap-2">
                        <label htmlFor="amount" className="text-sm font-medium">Amount ($)</label>
                        <Input 
                          id="amount" 
                          type="number" 
                          placeholder="0.00" 
                          value={sendAmount}
                          onChange={(e) => setSendAmount(e.target.value)}
                          className="rounded-xl border-border"
                        />
                      </div>
                    </div>
                    <DialogFooter className="flex-col gap-2">
                      <Button 
                        onClick={() => handleSendMoney()} 
                        disabled={isLoading}
                        className="w-full bg-primary rounded-xl py-6 font-bold flex items-center justify-center gap-2"
                      >
                        {isLoading ? <Loader2 className="animate-spin" /> : <ShieldCheck size={18} />}
                        Confirm & Verify
                      </Button>
                      <p className="text-[9px] text-text-muted font-bold uppercase tracking-widest text-center flex items-center justify-center gap-1.5 translate-y-1">
                        <Fingerprint size={10} /> Secure biometric or pin required
                      </p>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Button 
                  variant="ghost" 
                  size="icon" 
                  className={`rounded-full h-11 w-11 hover:bg-primary/5 transition-all relative ${activeTab === 'notifications' ? 'bg-primary/10 text-primary' : 'text-text-muted'}`}
                  onClick={() => setActiveTab("notifications")}
                >
                  <Bell size={20} />
                  {notifications.some(n => !n.read) && (
                    <span className="absolute top-2.5 right-2.5 w-2 h-2 bg-destructive rounded-full border-2 border-white" />
                  )}
                </Button>

              <div className="w-9 h-9 bg-border rounded-full overflow-hidden border-2 border-white card-shadow shrink-0">
                <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.uid || 'default'}`} alt="Avatar" referrerPolicy="no-referrer" />
              </div>
              </div>
            </header>

            {/* Biometric & Permission Alerts */}
            {isBiometricAvailable && !userData?.credentialId && activeTab === "dashboard" && (
                <motion.div 
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-primary/5 border border-primary/20 rounded-3xl p-6 mb-8 flex flex-col sm:flex-row items-center justify-between gap-6 group hover:bg-primary/10 transition-all card-shadow-sm"
                >
                  <div className="flex items-center gap-5 text-center sm:text-left">
                    <div className="w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center text-primary group-hover:scale-110 transition-transform duration-500">
                      <Fingerprint size={28} />
                    </div>
                    <div>
                      <h4 className="font-black text-lg text-primary tracking-tight">Allow Fingerprint Access</h4>
                      <p className="text-xs font-bold text-text-muted max-w-sm">Secure your wallet with biometrics. Replace PIN codes with instant fingerprint verification.</p>
                    </div>
                  </div>
                  <Button 
                    onClick={() => setActiveTab("settings")}
                    className="bg-primary hover:bg-primary/90 text-white font-black px-10 h-12 rounded-2xl shadow-lg shadow-primary/20 active:scale-95 transition-all w-full sm:w-auto"
                  >
                    Setup Now
                  </Button>
                </motion.div>
            )}

            {isInIframe && isBiometricAvailable && activeTab === "dashboard" && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="bg-amber-50/50 border border-amber-200/50 rounded-3xl p-6 mb-8 flex flex-col sm:flex-row items-center gap-6"
                >
                  <div className="w-14 h-14 bg-amber-100/50 rounded-2xl flex items-center justify-center text-amber-600">
                    <ShieldAlert size={28} />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <h4 className="font-bold text-amber-900">Preview Mode Limitation</h4>
                    <p className="text-xs text-amber-800/70 font-medium">To securely "allow finger print" access, please open this application in a new tab. Browser security policies restrict biometric prompts inside of preview windows.</p>
                  </div>
                  <Button 
                    variant="outline"
                    onClick={() => window.open(window.location.href, "_blank")}
                    className="border-amber-200 text-amber-900 font-bold px-8 h-12 rounded-2xl hover:bg-amber-100 transition-all w-full sm:w-auto bg-white/50"
                  >
                    Open Full App
                  </Button>
                </motion.div>
            )}

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Balance Card */}
              <Card className="lg:col-span-2 rounded-[32px] border-border card-shadow p-8 flex flex-col justify-between bg-white relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full -mr-32 -mt-32 blur-3xl" />
                <div className="relative z-10 flex flex-col h-full">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-text-muted text-sm font-medium">Total Balance</p>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={handleToggleBalance}
                      className="h-8 w-8 rounded-full hover:bg-background text-text-muted transition-colors"
                    >
                      {isBalanceVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                    </Button>
                  </div>
                  <h2 className="text-5xl font-bold tracking-tight mb-8">
                    {isBalanceVisible ? (
                      isProcessingTransaction ? (
                        <div className="flex items-center gap-3">
                           <span className="opacity-50">${userData?.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                           <Loader2 size={24} className="animate-spin text-primary" />
                        </div>
                      ) : (
                        `$${userData?.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || "0.00"}`
                      )
                    ) : (
                      "$ ••••"
                    )}
                  </h2>
                       <div className="flex gap-3 relative z-10 mt-auto">
                  <Button variant="default" className="bg-primary hover:bg-primary/90 rounded-xl px-8 py-6 font-semibold" onClick={() => setActiveTab("payouts")}>
                    Withdraw
                  </Button>
                  <Button 
                    variant="outline" 
                    className="border-border rounded-xl px-8 py-6 font-semibold text-text-main hover:bg-background"
                    onClick={() => setIsDepositDialogOpen(true)}
                  >
                    <Plus className="mr-2 h-4 w-4" /> Add Funds
                  </Button>
                </div>
              </div>
            </Card>

              {/* Refer & Earn Card */}
              <div className="bg-primary/5 border border-primary/20 rounded-[32px] p-8 flex flex-col justify-between gap-6 card-shadow relative overflow-hidden group">
                <div className="absolute -right-4 -top-4 w-24 h-24 bg-primary/10 rounded-full blur-2xl group-hover:bg-primary/20 transition-all" />
                
                <div className="flex items-start justify-between relative z-10">
                  <div className="flex items-center gap-3">
                    <div className="p-3 bg-primary text-white rounded-2xl shadow-lg shadow-primary/20">
                      <Zap size={20} />
                    </div>
                    <div>
                      <h3 className="font-bold text-lg leading-none mb-1">Refer & Earn</h3>
                      <p className="text-[10px] text-primary font-black uppercase tracking-widest">Limited Offer</p>
                    </div>
                  </div>
                </div>

                <div className="relative z-10">
                  <p className="text-sm text-text-main font-bold mb-1">Refer & Earn $10.00</p>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Invite a friend! You'll earn $10.00 once they join and deposit $80.00 or more in their new account.
                  </p>
                </div>

                <div className="flex flex-col gap-3 relative z-10 mt-auto">
                  <Button 
                    onClick={() => {
                      const refLink = `${window.location.origin}?ref=${user?.uid}`;
                      navigator.clipboard.writeText(refLink);
                      toast.success("Referral link copied!");
                    }}
                    className="w-full bg-primary hover:bg-primary/90 text-white rounded-xl h-11 font-bold text-sm shadow-md"
                  >
                    <Copy className="mr-2 h-4 w-4" /> Copy Link
                  </Button>
                  <Button 
                    variant="ghost"
                    onClick={async () => {
                      const refLink = `${window.location.origin}?ref=${user?.uid}`;
                      if (navigator.share) {
                        try {
                          await navigator.share({
                            title: 'Join Chipa Cash',
                            text: 'Join me on Chipa Cash - the modern digital wallet. Use my link to get started!',
                            url: refLink,
                          });
                        } catch (err) {
                          console.log('Share failed:', err);
                        }
                      }
                    }}
                    className="w-full text-primary hover:bg-primary/10 rounded-xl h-11 font-bold text-sm"
                  >
                    <Share2 className="mr-2 h-4 w-4" /> Share with Friends
                  </Button>
                </div>
              </div>
            </div>

            {/* Transactions Section */}
            <Card className="rounded-[40px] border-border lg-card-shadow flex-1 overflow-hidden flex flex-col bg-white">
              <CardHeader className="flex flex-row items-center justify-between px-8 py-6">
                <CardTitle className="text-xl font-bold">Recent Activity</CardTitle>
                <Button variant="link" className="text-primary font-bold p-0 h-auto hover:no-underline" onClick={() => setActiveTab("wallet")}>View all</Button>
              </CardHeader>
              <Separator className="bg-background" />
              <ScrollArea className="flex-1">
                <div className="px-8 flex flex-col">
                  {transactions.length === 0 ? (
                    <div className="py-24 text-center flex flex-col items-center gap-4">
                      <div className="w-16 h-16 bg-background rounded-full flex items-center justify-center text-text-muted">
                        <History size={32} className="opacity-20" />
                      </div>
                      <p className="text-text-muted font-bold">No transactions yet.</p>
                    </div>
                  ) : (
                    transactions.slice(0, 5).map((tx, idx) => (
                      <TransactionItem 
                        key={`${tx.id}-${idx}`} 
                        transaction={tx} 
                        currentUserId={user?.uid} 
                        onSelect={(t) => {
                          setSelectedTransaction(t);
                          setIsTxDetailOpen(true);
                        }}
                      />
                    ))
                  )}
                </div>
              </ScrollArea>
            </Card>
          </motion.div>
        )}

        {activeTab === "wallet" && (
          <motion.div 
            key="wallet"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-8"
          >
            <header>
              <h1 className="text-2xl font-bold">Your Wallet</h1>
              <p className="text-text-muted text-sm">Real-time overview of your digital assets</p>
            </header>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="rounded-[32px] p-8 card-shadow bg-primary text-white">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-white/10 rounded-2xl">
                      <Wallet size={24} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <p className="text-white/70 text-sm">Chipa Balance</p>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          onClick={handleToggleBalance}
                          className="h-8 w-8 rounded-full hover:bg-white/10 text-white/50 hover:text-white transition-colors p-0"
                        >
                          {isBalanceVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                        </Button>
                      </div>
                      <h2 className="text-4xl font-bold">
                        {isBalanceVisible ? `$${userData?.balance.toFixed(2)}` : "$ ••••"}
                      </h2>
                    </div>
                  </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1 bg-white/10 border-white/20 text-white hover:bg-white/20 rounded-xl" onClick={() => setIsSendDialogOpen(true)}>
                    <Send className="mr-2 h-4 w-4" /> Send
                  </Button>
                  <Button 
                    variant="outline" 
                    className="flex-1 bg-white/10 border-white/20 text-white hover:bg-white/20 rounded-xl" 
                    onClick={() => setIsDepositDialogOpen(true)}
                  >
                    <Plus className="mr-2 h-4 w-4" /> Deposit
                  </Button>
                </div>
              </Card>

              {/* Referral Bonus Settings */}
              <Card className="rounded-[32px] p-8 card-shadow bg-white border-border">
                <div className="flex items-center gap-4 mb-6">
                  <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl">
                    <Zap size={24} />
                  </div>
                  <div>
                    <h3 className="font-bold">Refer & Earn Program</h3>
                    <p className="text-xs text-text-muted">Earn bonuses for inviting friends</p>
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="p-4 bg-background rounded-2xl border border-border/50">
                    <p className="text-xs font-black text-text-muted uppercase tracking-widest mb-3">Your Referral Link</p>
                    <div className="flex items-center gap-2">
                      <code className="bg-white px-3 py-2 rounded-lg border border-border text-[10px] flex-1 font-mono break-all line-clamp-1">
                        {`${window.location.origin}?ref=${user?.uid}`}
                      </code>
                      <Button 
                        size="icon" 
                        variant="ghost" 
                        className="shrink-0 h-9 w-9 rounded-xl hover:bg-primary/5 hover:text-primary"
                        onClick={() => {
                          const refLink = `${window.location.origin}?ref=${user?.uid}`;
                          navigator.clipboard.writeText(refLink);
                          toast.success("Referral link copied!");
                        }}
                      >
                        <Copy size={16} />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 p-4 bg-primary/5 rounded-2xl border border-primary/10">
                    <div>
                      <p className="text-sm font-bold text-primary">Referral Reward</p>
                      <p className="text-xs text-text-muted leading-relaxed">Earn $10.00 for every friend who joins and deposits $80.00 or more.</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xl font-black text-primary">$10.00</p>
                      <p className="text-[10px] font-bold text-text-muted uppercase tracking-widest">Commission</p>
                    </div>
                  </div>
                </div>
              </Card>

              <Card className="rounded-[32px] p-8 card-shadow bg-white border-border">
                <div className="flex items-center gap-4 mb-4">
                  <div className="p-3 bg-success/10 text-success rounded-2xl">
                    <ArrowUpRight size={24} />
                  </div>
                  <div>
                    <p className="text-text-muted text-sm">Estimated Net Worth</p>
                    <h2 className="text-4xl font-bold tracking-tight">
                      {isBalanceVisible ? `$${(userData?.balance || 0).toFixed(2)}` : "$ ••••"}
                    </h2>
                  </div>
                </div>
                <div className="w-full bg-border h-2 rounded-full overflow-hidden">
                  <div className="bg-success h-full w-[100%]" />
                </div>
                <p className="text-xs text-text-muted mt-2">All funds are verified and secured</p>
              </Card>
            </div>

            <div className="space-y-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <h3 className="text-xl font-bold">Transaction History</h3>
                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                   <div className="relative flex-1 md:w-64">
                      <Input 
                        placeholder="Search activity..." 
                        value={txSearchQuery}
                        onChange={(e) => setTxSearchQuery(e.target.value)}
                        className="pl-10 rounded-2xl h-11 border-border focus:ring-4 focus:ring-primary/5 font-bold text-xs"
                      />
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" size={14} />
                   </div>
                   <div className="relative">
                     <select 
                      value={txTypeFilter}
                      onChange={(e) => setTxTypeFilter(e.target.value as any)}
                      className="bg-white border border-border rounded-2xl px-5 h-11 text-[10px] font-black uppercase tracking-widest focus:outline-none focus:ring-4 focus:ring-primary/5 transition-all appearance-none cursor-pointer hover:border-primary/30 min-w-[140px] pr-10"
                     >
                       <option value="all">All activity</option>
                       <option value="in">Incoming</option>
                       <option value="out">Outgoing</option>
                     </select>
                     <Filter className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-text-muted" size={12} />
                   </div>
                </div>
              </div>

              <Card className="rounded-[40px] border-border lg-card-shadow overflow-hidden bg-white">
                <ScrollArea className="h-[500px]">
                  <div className="divide-y divide-border">
                    {filteredTransactions.length > 0 ? (
                      filteredTransactions.map((tx, idx) => (
                        <TransactionItem 
                          key={`${tx.id}-${idx}`} 
                          transaction={tx} 
                          currentUserId={user?.uid} 
                          onSelect={(t) => {
                            setSelectedTransaction(t);
                            setIsTxDetailOpen(true);
                          }}
                        />
                      ))
                    ) : (
                      <div className="p-24 text-center flex flex-col items-center gap-4">
                        <div className="w-20 h-20 bg-background rounded-full flex items-center justify-center text-text-muted">
                          <History size={40} className="opacity-20" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-text-main font-bold">No transactions match your search</p>
                          <p className="text-xs text-text-muted max-w-[240px] mx-auto opacity-70">
                            Try adjusting your filters or search keywords to find what you're looking for.
                          </p>
                        </div>
                        { (txSearchQuery || txTypeFilter !== "all" ) && (
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="rounded-xl mt-2 font-bold text-xs px-6"
                            onClick={() => { setTxSearchQuery(""); setTxTypeFilter("all"); }}
                          >
                            Reset Filters
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </Card>
            </div>
          </motion.div>
        )}

              {activeTab === "cards" && (
                <motion.div 
                  key="cards"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-8"
                >
            <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
              <div>
                <h1 className="text-2xl font-bold">Payment Cards</h1>
                <p className="text-text-muted text-sm">Manage your external payment cards and linked wallets</p>
              </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <Card className="rounded-[40px] border-border card-shadow bg-white overflow-hidden p-8 flex flex-col justify-between h-[360px]">
                <div>
                  <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mb-6">
                    <CreditCard size={32} />
                  </div>
                  <h3 className="text-2xl font-bold mb-3">Stripe Cards</h3>
                  <p className="text-text-muted text-sm leading-relaxed">
                    Manage your commercial cards and spending limits directly through your Stripe dashboard. Access your issued virtual and physical cards securely.
                  </p>
                </div>
                <Button 
                  className="w-full bg-[#635BFF] hover:bg-[#635BFF]/90 rounded-2xl py-6 font-bold"
                  onClick={() => window.open("https://dashboard.stripe.com/test/cards", "_blank")}
                >
                  Go to Stripe Cards <ExternalLink size={16} className="ml-2" />
                </Button>
              </Card>

              <Card className="rounded-[40px] border-border card-shadow bg-white overflow-hidden p-8 flex flex-col justify-between h-[360px]">
                <div>
                  <div className="w-14 h-14 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mb-6">
                    <Smartphone size={32} />
                  </div>
                  <h3 className="text-2xl font-bold mb-3">Link Pay Wallet</h3>
                  <p className="text-text-muted text-sm leading-relaxed">
                    Connect your Link Pay account to view your balance, manage linked debit cards, and authorize instant payouts to your mobile wallet.
                  </p>
                </div>
                <Button 
                  className="w-full bg-indigo-600 hover:bg-indigo-700 rounded-2xl py-6 font-bold"
                  onClick={() => window.open("https://link.co/", "_blank")}
                >
                  Manage Link Account <ExternalLink size={16} className="ml-2" />
                </Button>
              </Card>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-[32px] p-8 mt-4 flex items-start gap-4">
              <div className="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center shrink-0">
                <AlertCircle size={20} />
              </div>
              <div>
                <h4 className="font-bold text-amber-900 mb-1">Security Notice</h4>
                <p className="text-sm text-amber-800 opacity-80 leading-relaxed">
                  For your protection, card issuance is now handled exclusively through our certified partners Stripe and Link Pay. Previous internal virtual cards have been deprecrated in favor of these more secure integrations.
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === "payouts" && (
          <motion.div 
            key="payouts"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-8"
          >
            <header>
              <h1 className="text-xl lg:text-2xl font-bold">Payouts</h1>
              <p className="text-text-muted text-sm">Manage your earnings and withdrawal history</p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="rounded-[32px] border-border card-shadow p-8 bg-white">
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-12 h-12 bg-success/10 text-success rounded-2xl flex items-center justify-center">
                    <ArrowUpRight size={24} />
                  </div>
                  <div>
                    <p className="text-text-muted text-sm font-medium">Available for Payout</p>
                    <h3 className="text-3xl font-bold">${(userData?.balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</h3>
                  </div>
                </div>
                <Button className="w-full bg-primary py-6 rounded-xl font-bold" onClick={() => {
                  setPayoutAmount("");
                  setPayoutDetails("");
                  setIsPayoutDialogOpen(true);
                }} disabled={isLoading}>
                  {isLoading ? <Loader2 className="animate-spin mr-2" /> : "Confirm your pay out"}
                </Button>
              </Card>

              <Card className="rounded-[32px] border-border card-shadow p-8 bg-white">
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-12 h-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center">
                    <History size={24} />
                  </div>
                  <div>
                    <p className="text-text-muted text-sm font-medium">Pending Payouts</p>
                    <h3 className="text-3xl font-bold">$0.00</h3>
                  </div>
                </div>
                <p className="text-xs text-text-muted">Next scheduled payout: Monday, May 22</p>
              </Card>
            </div>

            {/* Filter Controls */}
            <div className="flex flex-col md:flex-row gap-4 mt-2 items-end">
              <div className="grid w-full md:w-64 gap-1.5">
                <label className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em] px-1">Filter by Status</label>
                <div className="relative group">
                  <select 
                    value={payoutStatusFilter}
                    onChange={(e) => setPayoutStatusFilter(e.target.value)}
                    className="w-full bg-white border border-border rounded-2xl px-5 py-3 text-sm font-bold focus:outline-none focus:ring-4 focus:ring-primary/5 transition-all appearance-none cursor-pointer pr-10 hover:border-primary/30"
                  >
                    <option value="all">All Available Statuses</option>
                    <option value="pending">Pending Processing</option>
                    <option value="completed">Success / Completed</option>
                    <option value="failed">Failed / Declined</option>
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-text-muted">
                    <Filter size={14} />
                  </div>
                </div>
              </div>
              <div className="grid w-full md:flex-1 gap-1.5">
                <label className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em] px-1">Date Range</label>
                <div className="flex items-center gap-3">
                  <div className="relative flex-1">
                    <Input 
                      type="date" 
                      value={payoutDateStart}
                      onChange={(e) => setPayoutDateStart(e.target.value)}
                      className="w-full rounded-2xl py-6 pl-10 h-12 border-border focus:ring-4 focus:ring-primary/5 font-bold text-sm"
                    />
                    <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" size={14} />
                  </div>
                  <span className="text-text-muted/40 font-black text-[10px] uppercase tracking-widest">to</span>
                  <div className="relative flex-1">
                    <Input 
                      type="date" 
                      value={payoutDateEnd}
                      onChange={(e) => setPayoutDateEnd(e.target.value)}
                      className="w-full rounded-2xl py-6 pl-10 h-12 border-border focus:ring-4 focus:ring-primary/5 font-bold text-sm"
                    />
                    <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" size={14} />
                  </div>
                </div>
              </div>
              {(payoutStatusFilter !== "all" || payoutDateStart || payoutDateEnd) && (
                <Button 
                  variant="ghost" 
                  onClick={() => { setPayoutStatusFilter("all"); setPayoutDateStart(""); setPayoutDateEnd(""); }}
                  className="rounded-2xl h-12 px-5 text-text-muted hover:text-primary hover:bg-primary/5 font-bold text-xs"
                >
                  Reset
                </Button>
              )}
            </div>

            <Card className="rounded-[32px] border-border card-shadow flex-1 overflow-hidden flex flex-col bg-white">
              <CardHeader className="px-8 py-6 flex flex-row items-center justify-between">
                <CardTitle className="text-lg font-bold">Payout History Report</CardTitle>
                {filteredPayouts.length > 0 && (
                  <Badge variant="outline" className="rounded-full px-4 py-1.5 bg-background border-none text-[10px] text-primary font-black uppercase tracking-widest">
                    {filteredPayouts.length} {filteredPayouts.length === 1 ? 'Record' : 'Records'}
                  </Badge>
                )}
              </CardHeader>
              <Separator className="bg-background" />
              <ScrollArea className="flex-1 min-h-[400px]">
                {filteredPayouts.length === 0 ? (
                  <div className="p-20 text-center flex flex-col items-center gap-4">
                    <div className="w-16 h-16 bg-background rounded-full flex items-center justify-center text-text-muted">
                      {payouts.length > 0 ? <Filter size={32} className="opacity-20" /> : <History size={32} className="opacity-20" />}
                    </div>
                    <p className="text-text-main font-bold">
                      {payouts.length > 0 ? "No matching records" : "No payout history found"}
                    </p>
                    <p className="text-xs text-text-muted max-w-xs leading-relaxed">
                      {payouts.length > 0 ? "Adjust your status or date filters to expand your search." : "Your transaction history will appear here once you've initiated a withdrawal."}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col">
                    {filteredPayouts.map((payout) => (
                      <PayoutItem key={payout.id} payout={payout} />
                    ))}
                  </div>
                )}
              </ScrollArea>
            </Card>
          </motion.div>
        )}

        {activeTab === "notifications" && (
          <motion.div 
            key="notifications"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-8"
          >
            <header className="flex items-center justify-between">
              <div>
                <h1 className="text-xl lg:text-2xl font-bold">Notifications</h1>
                <p className="text-text-muted text-sm">Stay updated with your account activity</p>
              </div>
              <Button 
                variant="outline" 
                size="sm" 
                className="rounded-xl border-border text-xs font-bold"
                onClick={() => {
                  // Mark all as read
                  notifications.forEach(async (n) => {
                    if (!n.read) {
                      await setDoc(doc(db, "users", user.uid, "notifications", n.id), { read: true }, { merge: true });
                    }
                  });
                  toast.success("All notifications marked as read");
                }}
              >
                Mark all as read
              </Button>
            </header>

            <div className="flex flex-col gap-4">
              {notifications.length === 0 ? (
                <div className="bg-white rounded-[40px] border border-border p-20 flex flex-col items-center justify-center text-center">
                  <div className="w-16 h-16 bg-background rounded-full flex items-center justify-center text-text-muted/20 mb-4">
                    <Bell size={32} />
                  </div>
                  <h3 className="font-bold text-lg mb-1">No new updates</h3>
                  <p className="text-text-muted text-sm max-w-xs">We'll notify you here when something important happens.</p>
                </div>
              ) : (
                notifications.map((n) => (
                  <Card 
                    key={n.id} 
                    className={`rounded-[32px] border-border p-6 transition-all hover:bg-slate-50 cursor-pointer ${!n.read ? 'bg-primary/[0.02] border-primary/20' : 'bg-white'}`}
                    onClick={async () => {
                      if (!n.read) {
                        await setDoc(doc(db, "users", user.uid, "notifications", n.id), { read: true }, { merge: true });
                      }
                    }}
                  >
                    <div className="flex items-start gap-4">
                      <div className={`p-3 rounded-2xl shrink-0 ${
                        n.type === 'success' ? 'bg-success/10 text-success' :
                        n.type === 'warning' ? 'bg-amber-100 text-amber-600' :
                        n.type === 'error' ? 'bg-destructive/10 text-destructive' :
                        'bg-primary/10 text-primary'
                      }`}>
                        {n.type === 'success' ? <CheckCircle2 size={20} /> :
                         n.type === 'warning' ? <AlertCircle size={20} /> :
                         n.type === 'error' ? <ShieldAlert size={20} /> :
                         <Bell size={20} />}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-1">
                          <h4 className="font-bold text-sm text-slate-900">{n.title}</h4>
                          <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                            {n.date?.seconds ? new Date(n.date.seconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 
                             (n.date instanceof Date ? n.date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Now')}
                          </span>
                        </div>
                        <p className="text-xs text-text-muted leading-relaxed font-medium">{n.message}</p>
                      </div>
                      {!n.read && (
                        <div className="w-2.5 h-2.5 bg-primary rounded-full shrink-0 animate-pulse mt-1.5" />
                      )}
                    </div>
                  </Card>
                ))
              )}
            </div>
          </motion.div>
        )}

        {activeTab === "settings" && (
          <motion.div 
            key="settings"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-8 max-w-4xl"
          >
            <header>
              <h1 className="text-2xl font-bold">Settings</h1>
              <p className="text-text-muted text-sm">Manage your account security and preferences</p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="rounded-[32px] p-8 card-shadow bg-white border-border">
                <div className="flex items-center gap-4 mb-6">
                  <div className="p-3 bg-primary/10 text-primary rounded-2xl">
                    <Fingerprint size={24} />
                  </div>
                  <div>
                    <h3 className="font-bold">Biometric Security</h3>
                    <p className="text-xs text-text-muted">Fast & secure access using fingerprint</p>
                  </div>
                </div>
                
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-background rounded-2xl">
                    <div>
                      <p className="text-sm font-bold">Biometric Authentication</p>
                      <p className="text-[10px] text-text-muted font-medium uppercase tracking-wider">
                        {userData?.credentialId ? "Currently Enabled" : "Not Linked"}
                      </p>
                    </div>
                    {userData?.credentialId ? (
                      <div className="w-10 h-10 rounded-full bg-success/10 text-success flex items-center justify-center">
                        <Check size={20} />
                      </div>
                    ) : (
                      <Button onClick={handleEnrollBiometrics} size="sm" className="rounded-xl font-bold text-xs bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary transition-all">
                        Setup
                      </Button>
                    )}
                  </div>
                  <p className="text-[10px] text-text-muted italic px-2">
                    Used for viewing card details and revealing balance without a PIN.
                  </p>
                </div>
              </Card>

              <Card className="rounded-[32px] p-8 card-shadow bg-white border-border">
                <div className="flex items-center gap-4 mb-6">
                  <div className="p-3 bg-primary/10 text-primary rounded-2xl">
                    <Lock size={24} />
                  </div>
                  <div>
                    <h3 className="font-bold">Security PIN</h3>
                    <p className="text-xs text-text-muted">Manual identity verification</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-text-muted uppercase tracking-widest px-1">New PIN (4 digits)</label>
                    <Input 
                      type="password" 
                      maxLength={4}
                      placeholder="••••"
                      value={newPinValue}
                      onChange={(e) => setNewPinValue(e.target.value.replace(/\D/g, ''))}
                      className="rounded-2xl h-12 border-border font-black text-lg tracking-[0.5em] text-center"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-text-muted uppercase tracking-widest px-1">Confirm PIN</label>
                    <Input 
                      type="password" 
                      maxLength={4}
                      placeholder="••••"
                      value={confirmPinValue}
                      onChange={(e) => setConfirmPinValue(e.target.value.replace(/\D/g, ''))}
                      className="rounded-2xl h-12 border-border font-black text-lg tracking-[0.5em] text-center"
                    />
                  </div>
                  <Button 
                    onClick={handleUpdatePin} 
                    disabled={isLoading || newPinValue.length < 4}
                    className="w-full bg-primary rounded-2xl py-6 font-bold shadow-lg shadow-primary/20"
                  >
                    {isLoading ? <Loader2 className="animate-spin" /> : (userData?.pin ? "Update PIN" : "Set Security PIN")}
                  </Button>
                </div>
              </Card>

              <Card className="rounded-[32px] p-8 card-shadow bg-white border-border md:col-span-2">
                 <div className="flex items-center gap-4 mb-6">
                    <div className="p-3 bg-background text-text-muted rounded-2xl">
                      <UserIcon size={24} />
                    </div>
                    <div>
                      <h3 className="font-bold">Account Information</h3>
                      <p className="text-xs text-text-muted">Personal details and preferences</p>
                    </div>
                 </div>
                 <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Full Name</p>
                      <p className="font-bold">{userData?.displayName}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Email Address</p>
                      <p className="font-bold">{userData?.email}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Member Since</p>
                      <p className="font-bold">
                        {userData?.createdAt?.seconds ? new Date(userData.createdAt.seconds * 1000).toLocaleDateString() : 'N/A'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Account Level</p>
                      <Badge className="bg-success text-white border-none rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest">Verified</Badge>
                    </div>
                 </div>
              </Card>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

        {/* PIN Verification Dialog */}
        <Dialog open={isPinDialogOpen} onOpenChange={setIsPinDialogOpen}>
          <DialogContent className="sm:max-w-[400px] rounded-[40px] p-0 border-none overflow-hidden bg-background">
            <div className="p-10 text-center">
              <div className="mb-8 flex justify-center">
                <div className="w-20 h-20 rounded-[32px] bg-white lg-card-shadow flex items-center justify-center text-primary">
                  <Lock size={32} />
                </div>
              </div>

              <h2 className="text-2xl font-black tracking-tight mb-2">Security PIN</h2>
              <p className="text-text-muted text-sm leading-relaxed mb-8 max-w-[280px] mx-auto font-medium">
                Enter your 4-digit security PIN to verify your identity.
              </p>

              <div className="flex justify-center gap-3 mb-10">
                <Input 
                  type="password"
                  maxLength={4}
                  value={pinValue}
                  onChange={(e) => setPinValue(e.target.value)}
                  className="w-48 h-16 text-center text-3xl font-black tracking-[0.5em] rounded-2xl border-border bg-white focus:ring-4 focus:ring-primary/5"
                  autoFocus
                />
              </div>

              <div className="flex flex-col gap-3">
                <Button 
                  onClick={handlePinSubmit}
                  disabled={pinValue.length < 4 || isLoading}
                  className="w-full h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black text-lg shadow-lg shadow-primary/20 transition-all"
                >
                  {isLoading ? <Loader2 className="animate-spin" /> : "Verify PIN"}
                </Button>

                <button 
                  type="button"
                  onClick={() => setIsForgotPinDialogOpen(true)}
                  disabled={isLoading}
                  className="text-[10px] font-black text-primary hover:underline uppercase tracking-widest mt-2 mb-4"
                >
                  Forgot Security PIN?
                </button>

                <Button 
                  variant="ghost"
                  onClick={() => {
                    setIsPinDialogOpen(false);
                    setPinValue("");
                    setPinAction(null);
                  }}
                  className="w-full h-12 rounded-xl text-text-muted font-bold"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Forgot PIN Email Verification Dialog */}
        <Dialog open={isForgotPinDialogOpen} onOpenChange={setIsForgotPinDialogOpen}>
          <DialogContent className="sm:max-w-[400px] rounded-[40px] p-0 border-none overflow-hidden bg-background">
            <div className="p-10 text-center">
              <div className="mb-8 flex justify-center">
                <div className="w-20 h-20 rounded-[32px] bg-white lg-card-shadow flex items-center justify-center text-primary">
                  <Mail size={32} />
                </div>
              </div>

              <h2 className="text-2xl font-black tracking-tight mb-2">Verify Account</h2>
              <p className="text-text-muted text-sm leading-relaxed mb-8 max-w-[280px] mx-auto font-medium">
                To reset your security PIN, please enter your registered account email.
              </p>

              <div className="space-y-4 mb-8">
                <div className="relative group text-left">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted opacity-40 group-focus-within:opacity-100 transition-opacity" size={18} />
                  <Input 
                    type="email"
                    placeholder="Enter account email"
                    value={forgotPinEmail}
                    onChange={(e) => setForgotPinEmail(e.target.value)}
                    className="h-14 pl-12 rounded-2xl border-border bg-white focus:ring-4 focus:ring-primary/5 transition-all font-bold"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <Button 
                  onClick={handleForgotPin}
                  disabled={!forgotPinEmail || isLoading}
                  className="w-full h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black text-lg shadow-lg shadow-primary/20 transition-all font-sans"
                >
                  {isLoading ? <Loader2 className="animate-spin" /> : "Send Reset Link"}
                </Button>
                <Button 
                  variant="ghost"
                  onClick={() => {
                    setIsForgotPinDialogOpen(false);
                    setForgotPinEmail("");
                  }}
                  className="w-full h-12 rounded-xl text-text-muted font-bold"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Biometric Verification Dialog */}
        <Dialog open={isBiometricDialogOpen} onOpenChange={setIsBiometricDialogOpen}>
          <DialogContent className="sm:max-w-[400px] rounded-[40px] p-0 border-none overflow-hidden bg-background">
            <div className="p-10 text-center">
              <div className="mb-8 flex justify-center">
                <div className="relative">
                  <div className={`w-24 h-24 rounded-[32px] bg-white lg-card-shadow flex items-center justify-center transition-all duration-500 ${
                    isBiometricSuccess ? 'text-success ring-4 ring-success/20' : 
                    isBiometricScanning ? 'text-primary animate-pulse' : 'text-text-muted opacity-80'
                  }`}>
                    {isBiometricSuccess ? <ShieldCheck size={48} /> : <Fingerprint size={48} />}
                  </div>
                  
                  {isBiometricScanning && (
                    <motion.div 
                      className="absolute inset-x-0 h-1 bg-primary shadow-[0_0_15px_rgba(var(--primary),0.5)] z-10"
                      initial={{ top: "10%" }}
                      animate={{ top: "90%" }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
                    />
                  )}
                </div>
              </div>

              <h2 className="text-2xl font-black tracking-tight mb-2">
                {isBiometricSuccess ? "Identity Verified" : (userData?.credentialId ? "Biometric Security" : "Link Biometrics")}
              </h2>
              <p className="text-text-muted text-sm leading-relaxed mb-10 max-w-[280px] mx-auto font-medium">
                {isBiometricSuccess 
                  ? "Access granted. Verification successful." 
                  : (userData?.credentialId 
                      ? "Verifying your identity using your device's native fingerprint or face sensor." 
                      : "Link your device's biometric sensor to securely authorize sensitive account actions.")}
              </p>

              {!isBiometricScanning && !isBiometricSuccess && (
                <Button 
                  onClick={handleBiometricAuth}
                  className="w-full h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black text-lg shadow-lg shadow-primary/20 transition-all flex items-center justify-center gap-3 active:scale-[0.95]"
                >
                  <Fingerprint size={20} />
                  {userData?.credentialId ? "Verify Identity" : "Enroll Device"}
                </Button>
              )}

              {isBiometricScanning && (
                <div className="h-16 flex items-center justify-center">
                   <div className="flex gap-1.5 justify-center">
                      {[0, 1, 2].map((i) => (
                        <motion.div
                          key={i}
                          className="w-2 h-2 bg-primary rounded-full"
                          animate={{ scale: [1, 1.5, 1], opacity: [0.3, 1, 0.3] }}
                          transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.2 }}
                        />
                      ))}
                   </div>
                </div>
              )}

              {isBiometricSuccess && (
                <div className="h-16 flex items-center justify-center">
                   <CheckCircle2 size={32} className="text-success animate-in zoom-in duration-300" />
                </div>
              )}
              
              <p className="mt-8 text-[10px] font-black tracking-[0.2em] text-text-muted uppercase opacity-40">
                Encrypted Session Active
              </p>

              {window.self !== window.top && !isBiometricSuccess && (
                <div className="mt-6 p-4 bg-primary/5 rounded-2xl">
                  <p className="text-[10px] font-bold text-primary leading-tight flex items-center justify-center gap-2">
                    <AlertCircle size={14} />
                    Try "Open in new tab" if scan fails in Preview
                  </p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Transaction Detail Dialog */}
        <Dialog open={isTxDetailOpen} onOpenChange={setIsTxDetailOpen}>
          <DialogContent className="sm:max-w-[420px] rounded-[40px] p-0 border-none overflow-hidden bg-background">
            {selectedTransaction && (
              <>
                <div className={`p-8 pb-10 text-center relative overflow-hidden ${
                  (selectedTransaction.toUid === user?.uid || (selectedTransaction.type === 'in' && !selectedTransaction.toUid)) 
                  ? 'bg-gradient-to-br from-success/20 to-success/5' 
                  : 'bg-gradient-to-br from-primary/10 to-primary/5'
                }`}>
                  <div className="absolute top-0 right-0 p-8">
                     <Badge variant="outline" className="bg-white/50 backdrop-blur-sm border-none uppercase font-black text-[10px] tracking-widest px-3 py-1">
                       {selectedTransaction.status}
                     </Badge>
                  </div>
                  
                  <div className="mt-8 mb-6 inline-flex w-20 h-20 rounded-[32px] bg-white lg-card-shadow items-center justify-center">
                    {(selectedTransaction.toUid === user?.uid || (selectedTransaction.type === 'in' && !selectedTransaction.toUid)) 
                      ? <ArrowDownLeft size={40} className="text-success" /> 
                      : <ArrowUpRight size={40} className="text-primary" />
                    }
                  </div>
                  
                  <h2 className="text-4xl font-black tracking-tight mb-2">
                    {(selectedTransaction.toUid === user?.uid || (selectedTransaction.type === 'in' && !selectedTransaction.toUid)) ? '+' : '-'}${selectedTransaction.amount.toFixed(2)}
                  </h2>
                  <p className="text-sm font-bold opacity-60 uppercase tracking-widest leading-none mb-1">
                    {(selectedTransaction.toUid === user?.uid || (selectedTransaction.type === 'in' && !selectedTransaction.toUid)) 
                      ? (selectedTransaction.fromName || selectedTransaction.name) 
                      : (selectedTransaction.toName || selectedTransaction.name)}
                  </p>
                  {(selectedTransaction.fromEmail || selectedTransaction.toEmail) && (
                    <p className="text-[10px] font-medium opacity-40 lowercase tracking-wider">
                      {(selectedTransaction.toUid === user?.uid || (selectedTransaction.type === 'in' && !selectedTransaction.toUid)) 
                        ? selectedTransaction.fromEmail 
                        : selectedTransaction.toEmail}
                    </p>
                  )}
                </div>

                <div className="p-8 pt-0 -mt-6">
                  <div className="bg-white rounded-[32px] p-6 lg-card-shadow space-y-6">
                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-1">
                        <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Date</p>
                        <p className="text-sm font-bold">
                           {selectedTransaction.date?.seconds 
                            ? new Date(selectedTransaction.date.seconds * 1000).toLocaleDateString(undefined, {
                                month: 'short', day: 'numeric', year: 'numeric'
                              }) 
                            : 'Pending'}
                        </p>
                      </div>
                      <div className="space-y-1 text-right">
                        <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Time</p>
                        <p className="text-sm font-bold">
                           {selectedTransaction.date?.seconds 
                            ? new Date(selectedTransaction.date.seconds * 1000).toLocaleTimeString(undefined, {
                                hour: '2-digit', minute: '2-digit'
                              }) 
                            : '--:--'}
                        </p>
                      </div>
                    </div>

                    <Separator className="bg-background/50" />

                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Description</p>
                      <p className="text-sm font-bold text-text-main leading-relaxed">
                        {selectedTransaction.description}
                      </p>
                    </div>

                    <Separator className="bg-background/50" />

                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-text-muted uppercase tracking-widest opacity-40">Transaction ID</p>
                      <div className="flex items-center justify-between gap-3 group">
                        <p className="text-xs font-mono font-bold opacity-60 truncate">
                          {selectedTransaction.id}
                        </p>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="h-8 w-8 p-0 rounded-xl hover:bg-background"
                          onClick={() => handleCopyTxId(selectedTransaction.id)}
                        >
                          {copiedId ? <Check size={14} className="text-success" /> : <Copy size={14} className="text-text-muted" />}
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="mt-8">
                    <Button 
                      onClick={() => setIsTxDetailOpen(false)}
                      className="w-full h-14 rounded-2xl bg-background hover:bg-background/80 text-text-main font-bold border-none"
                    >
                      Close Details
                    </Button>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={isDepositDialogOpen} onOpenChange={setIsDepositDialogOpen}>
          <DialogContent className="sm:max-w-[425px] rounded-3xl">
            <DialogHeader>
              <DialogTitle>Add Funds</DialogTitle>
              <DialogDescription>
                Choose your preferred payment method and amount.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-6 py-4">
              <div className="grid gap-3">
                <label className="text-sm font-bold text-text-muted uppercase tracking-wider">Select Method</label>
                <div className="grid grid-cols-3 gap-3">
                  <button 
                    onClick={() => setDepositMethod("stripe")}
                    className={`flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all gap-2 ${
                      depositMethod === "stripe" ? "border-primary bg-primary/5 text-primary" : "border-border hover:border-primary/30"
                    }`}
                  >
                    <CreditCard size={20} />
                    <span className="text-[10px] font-bold">Stripe</span>
                  </button>
                  <button 
                    onClick={() => setDepositMethod("mpesa")}
                    className={`flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all gap-2 ${
                      depositMethod === "mpesa" ? "border-success bg-success/5 text-success" : "border-border hover:border-success/30"
                    }`}
                  >
                    <Smartphone size={20} />
                    <span className="text-[10px] font-bold">M-Pesa</span>
                  </button>
                  <button 
                    onClick={() => setDepositMethod("airtel")}
                    className={`flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all gap-2 ${
                      depositMethod === "airtel" ? "border-destructive bg-destructive/5 text-destructive" : "border-border hover:border-destructive/30"
                    }`}
                  >
                    <Smartphone size={20} />
                    <span className="text-[10px] font-bold">Airtel</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-2">
                <label htmlFor="depositAmountGlobal" className="text-sm font-medium">Amount (USD)</label>
                <Input 
                  id="depositAmountGlobal" 
                  type="number" 
                  min="0.5"
                  placeholder="50.00" 
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="rounded-xl border-border"
                />
              </div>

              {(depositMethod === "mpesa" || depositMethod === "airtel") && (
                <div className="grid gap-2 animate-in slide-in-from-top-2 duration-300">
                  <label htmlFor="phoneNumberGlobal" className="text-sm font-medium">Phone Number</label>
                  <Input 
                    id="phoneNumberGlobal" 
                    type="tel" 
                    placeholder="+254..." 
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    className="rounded-xl border-border"
                  />
                </div>
              )}
              
              <p className="text-xs text-text-muted italic">* {depositMethod === "stripe" ? "Minimum deposit is $0.50" : "Mobile money charges may apply"}</p>
            </div>
            <DialogFooter className="flex-col gap-2">
              <Button 
                onClick={() => handleDeposit()} 
                disabled={isLoading}
                className={`w-full rounded-xl py-6 font-bold flex items-center justify-center gap-2 ${
                  depositMethod === "stripe" ? "bg-primary" : 
                  depositMethod === "mpesa" ? "bg-success hover:bg-success/90" : 
                  "bg-destructive hover:bg-destructive/90"
                }`}
              >
                {isLoading ? <Loader2 className="animate-spin" /> : <ShieldCheck size={18} />}
                {depositMethod === "stripe" ? "Verify & Pay" : "Verify & Send Push"}
              </Button>
              <p className="text-[9px] text-text-muted font-bold uppercase tracking-widest text-center flex items-center justify-center gap-1.5 translate-y-1">
                <Fingerprint size={10} /> Secure biometric or pin required
              </p>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={isPayoutDialogOpen} onOpenChange={setIsPayoutDialogOpen}>
          <DialogContent className="sm:max-w-[450px] rounded-[32px] p-0 overflow-hidden border-none card-shadow">
            <div className="bg-primary/5 p-8 pb-6">
              <DialogHeader>
                <DialogTitle className="text-2xl font-black text-slate-900">Withdraw Funds</DialogTitle>
                <DialogDescription className="text-slate-500 font-medium pt-1 text-sm">
                  Choose where you'd like to receive your money.
                </DialogDescription>
              </DialogHeader>
            </div>
            
            <div className="p-8 space-y-8">
              <div className="space-y-4">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Select Method</label>
                <div className="grid grid-cols-4 gap-3">
                  {(['stripe', 'linkpay', 'mpesa', 'airtel'] as const).map((method) => (
                    <button 
                      key={method}
                      onClick={() => (method === 'stripe' || method === 'linkpay') && setPayoutMethod(method)}
                      className={`relative flex flex-col items-center justify-center p-3 rounded-2xl border-2 transition-all gap-2 h-24 ${
                        payoutMethod === method ? "border-primary bg-primary/5 text-primary shadow-sm" : 
                        (method === 'mpesa' || method === 'airtel') ? "border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed opacity-80" :
                        "border-slate-100 hover:border-slate-200 text-slate-400"
                      }`}
                    >
                      {(method === 'mpesa' || method === 'airtel') && (
                        <div className="absolute top-1 right-1">
                          <Badge className="text-[6px] px-1 py-0 bg-slate-200 text-slate-500 uppercase font-black border-none">Soon</Badge>
                        </div>
                      )}
                      {method === 'stripe' && <CreditCard size={24} />}
                      {method === 'linkpay' && <ExternalLink size={24} />}
                      {method === 'mpesa' && <Smartphone size={24} />}
                      {method === 'airtel' && <Zap size={24} />}
                      <span className="text-[9px] font-black uppercase tracking-tighter truncate w-full text-center">
                        {method === 'stripe' ? 'Stripe Account' : 
                         method === 'linkpay' ? 'Link Pay' :
                         method === 'mpesa' ? 'M-Pesa' : 
                         method === 'airtel' ? 'Airtel Money' : method}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Amount (USD)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                    <Input 
                      type="number" 
                      placeholder="0.00" 
                      value={payoutAmount}
                      onChange={(e) => setPayoutAmount(e.target.value)}
                      className="rounded-2xl h-14 pl-8 border-slate-200 font-bold text-lg focus:ring-4 focus:ring-primary/5"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">
                    {payoutMethod === 'stripe' ? 'Stripe Connected Email/ID' : 
                     payoutMethod === 'linkpay' ? 'Link Pay Account ID' : 
                     payoutMethod === 'mpesa' ? 'M-Pesa Phone Number' : 'Airtel Money Number'}
                  </label>
                  <Input 
                    placeholder={payoutMethod === 'stripe' ? 'Enter Stripe email or account ID...' : 
                                 payoutMethod === 'linkpay' ? 'Enter Link Pay email or wallet ID...' : 
                                 payoutMethod === 'mpesa' ? 'Enter phone (e.g. +254...)' : 'Enter Airtel number...'} 
                    value={payoutDetails}
                    onChange={(e) => setPayoutDetails(e.target.value)}
                    className="rounded-2xl h-14 border-slate-200 font-medium text-sm focus:ring-4 focus:ring-primary/5"
                  />
                  <p className="text-[10px] text-slate-400 px-1 mt-1">
                    {payoutMethod === 'stripe' && "Funds will be sent to your connected Stripe account."}
                    {payoutMethod === 'linkpay' && "Fast, low-fee payout directly to your Link Pay wallet."}
                    {payoutMethod === 'mpesa' && "Funds will be sent via Safaricom M-Pesa B2C (Coming Soon)."}
                    {payoutMethod === 'airtel' && "Sent via Airtel Money transfer service (Coming Soon)."}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl space-y-2 border border-slate-100">
                <div className="flex justify-between text-[11px] font-bold text-slate-500">
                  <span>Balance Available</span>
                  <span className="text-slate-900">${userData?.balance?.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[11px] font-bold text-primary">
                  <span>Estimated Fee</span>
                  <span>${calculateFee(parseFloat(payoutAmount) || 0).toFixed(2)}</span>
                </div>
              </div>
            </div>

            <div className="p-8 pt-0">
              <Button 
                onClick={() => handleRequestPayout()} 
                disabled={isLoading}
                className="w-full h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-black text-lg shadow-xl shadow-primary/20 transition-all hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
              >
                {isLoading ? <Loader2 className="animate-spin mr-2" /> : <ShieldCheck size={22} />} 
                Confirm your pay out
              </Button>
              <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest text-center mt-4 flex items-center justify-center gap-1.5 pb-2">
                  <Fingerprint size={10} /> Secure biometric or pin verification required
              </p>
            </div>
          </DialogContent>
        </Dialog>

        {/* Transfer Countdown Overlay */}
        <AnimatePresence>
          {isTransferCountdownActive && pendingAction && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/80 backdrop-blur-md p-6"
            >
              <Card className="w-full max-w-md rounded-[40px] border-none p-10 bg-white card-shadow overflow-hidden relative">
                <div className="absolute top-0 left-0 right-0 h-1 bg-background">
                  <motion.div 
                    key={transferCountdown}
                    initial={{ width: "100%" }}
                    animate={{ width: "0%" }}
                    transition={{ duration: 10, ease: "linear" }}
                    className="h-full bg-primary"
                  />
                </div>

                <div className="flex flex-col items-center text-center space-y-6">
                  <div className="relative">
                    <div className="w-24 h-24 rounded-full border-4 border-primary/20 flex items-center justify-center">
                      <span className="text-4xl font-black text-primary">{transferCountdown}</span>
                    </div>
                    <motion.div 
                      animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.6, 0.3] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="absolute inset-0 rounded-full bg-primary/10"
                    />
                  </div>

                    <div className="space-y-2">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total Deduction</p>
                      <p className="text-3xl font-black text-slate-900">${(pendingAction.amount + pendingAction.fee).toFixed(2)}</p>
                    </div>

                    <div className="pt-2 border-t border-dashed border-slate-100 w-full">
                      <p className="text-slate-500 text-xs px-4">
                        {pendingAction.type === "send_money" ? (
                          <>Transferring <span className="font-bold text-slate-900">${pendingAction.amount.toFixed(2)}</span> to <span className="font-bold text-slate-900">{pendingAction.recipientData?.displayName}</span></>
                        ) : pendingAction.type === "payout" ? (
                          <>Withdrawing <span className="font-bold text-slate-900">${pendingAction.amount.toFixed(2)}</span> via {pendingAction.payoutMethod === 'linkpay' ? 'Link Pay' : pendingAction.payoutMethod?.toUpperCase()}</>
                        ) : (
                          <>Paying <span className="font-bold text-slate-900">${pendingAction.amount.toFixed(2)}</span> to <span className="font-bold text-slate-900">{pendingAction.merchant}</span></>
                        )}
                      </p>
                      {pendingAction.fee > 0 && (
                        <p className="text-[9px] font-black text-primary uppercase tracking-widest mt-1">
                          Includes ${pendingAction.fee.toFixed(2)} Platform Fee
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="w-full space-y-4 pt-4">
                    <div className="flex items-center justify-center gap-2 text-slate-400">
                      <ShieldCheck size={14} />
                      <span className="text-[10px] font-bold uppercase tracking-widest">Biometric Verified</span>
                    </div>
                    
                    <Button 
                      onClick={cancelPendingAction}
                      variant="outline" 
                      className="w-full h-14 rounded-2xl border-2 border-destructive/10 text-destructive hover:bg-destructive/5 font-bold text-base transition-all"
                    >
                      <X className="mr-2 h-5 w-5" /> Cancel Transaction
                    </Button>

                    <p className="text-[10px] text-slate-400 font-medium">
                      Transaction will execute automatically when countdown ends.
                    </p>
                  </div>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
