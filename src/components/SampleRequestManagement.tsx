import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  FlaskConical, 
  Plus, 
  Search, 
  Filter, 
  FileSpreadsheet, 
  Clock, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  RotateCcw, 
  Send, 
  Truck, 
  ShieldCheck, 
  ShoppingBag, 
  Calendar, 
  User, 
  FileText, 
  ChevronRight, 
  ChevronDown, 
  Building2, 
  Layers, 
  Eye, 
  Edit3, 
  Trash2, 
  Sliders, 
  Download, 
  RefreshCw, 
  Check, 
  X, 
  AlertCircle,
  HelpCircle,
  FileCheck,
  PackageCheck,
  TrendingUp,
  Percent,
  Timer
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { 
  SampleRequest, 
  SampleRequestStatus, 
  SampleDepartment, 
  DelayParty, 
  SampleRequestTimelineEvent, 
  SampleRequestDelayLog, 
  SampleRequestPerformanceTargets, 
  UserProfile, 
  Language 
} from '../types';
import { storageService } from '../services/storageService';
import { notifyUser } from '../services/notificationService';

interface SampleRequestManagementProps {
  lang: Language;
  user: UserProfile;
}

export default function SampleRequestManagement({ lang, user }: SampleRequestManagementProps) {
  const isAr = lang === 'ar';

  // Requests state with real-time sync
  const [requests, setRequests] = useState<SampleRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Performance targets
  const [targets, setTargets] = useState<SampleRequestPerformanceTargets>({
    salesSubmissionHours: 4,
    qualityReviewHours: 24,
    procurementConfirmHours: 48,
    supplierLeadDays: 5,
    totalCycleDays: 8
  });

  // Role simulation / department filter for testing and view filtering
  const [currentDeptView, setCurrentDeptView] = useState<'All' | 'Sales' | 'Quality' | 'Procurement' | 'Admin'>('All');
  
  // Real active user role
  const userRoles = user.roles || (user.role ? [user.role] : []);
  const isAdmin = userRoles.includes('Admin') || userRoles.includes('Warehouse Manager');
  const isSalesUser = userRoles.includes('Sales') || userRoles.includes('المبيعات') || isAdmin;
  const isQualityUser = userRoles.includes('Quality') || userRoles.includes('Quality Operations') || userRoles.includes('تشغيل جودة') || isAdmin;
  const isProcurementUser = userRoles.includes('Procurement') || userRoles.includes('Purchasing Operations') || userRoles.includes('المشتريات') || userRoles.includes('تشغيل مشتريات') || isAdmin;

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [delayFilter, setDelayFilter] = useState<'ALL' | 'DELAYED' | 'ON_TIME' | 'ARRIVED'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'cards' | 'analytics'>('table');

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditSalesModal, setShowEditSalesModal] = useState(false);
  const [showQualityModal, setShowQualityModal] = useState(false);
  const [showProcurementModal, setShowProcurementModal] = useState(false);
  const [showArrivalModal, setShowArrivalModal] = useState(false);
  const [showDelayLogModal, setShowDelayLogModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showTargetsModal, setShowTargetsModal] = useState(false);

  const [selectedRequest, setSelectedRequest] = useState<SampleRequest | null>(null);

  // Forms state
  // Sales form
  const [salesForm, setSalesForm] = useState({
    customerName: '',
    productName: '',
    requestedQuantity: '',
    reasonForRequest: '',
    requiredDeliveryDate: '',
    salesResponsibleName: user.displayName || user.username,
    salesNotes: '',
  });

  // Quality form
  const [qualityForm, setQualityForm] = useState({
    requiredSpecifications: '',
    qualityRequirements: '',
    approvedSampleQuantity: '',
    sampleType: 'عينة خام (Raw Material)',
    qualityNotes: '',
    qualityDecision: 'Approved' as 'Approved' | 'Rejected' | 'Modification Requested',
    returnReason: '',
  });

  // Procurement confirmation form
  const [procurementForm, setProcurementForm] = useState({
    supplierName: '',
    supplierConfirmationDate: new Date().toISOString().split('T')[0],
    expectedArrivalDate: '',
    purchaseOrderNumber: '',
    procurementNotes: '',
    procurementConfirmation: true,
  });

  // Arrival form
  const [arrivalForm, setArrivalForm] = useState({
    actualArrivalDate: new Date().toISOString().split('T')[0],
    receivedQuantity: '',
    deliveryNotes: '',
    arrivalConfirmed: true,
  });

  // Delay Log form
  const [delayForm, setDelayForm] = useState({
    responsibleParty: 'Supplier' as DelayParty,
    reason: '',
    correctiveAction: '',
  });

  // Load targets & subscribe to sample requests
  useEffect(() => {
    let unsubscribe: () => void = () => {};

    const init = async () => {
      try {
        setLoading(true);
        const t = await storageService.getSampleRequestTargets();
        setTargets(t);

        unsubscribe = storageService.subscribeToSampleRequests((data) => {
          setRequests(data);
          setLoading(false);
        });
      } catch (err) {
        console.error('Error loading sample requests data:', err);
        setLoading(false);
      }
    };

    init();

    return () => {
      unsubscribe();
    };
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const data = await storageService.getSampleRequests();
      setRequests(data || []);
      const t = await storageService.getSampleRequestTargets();
      setTargets(t);
    } catch (err) {
      console.error(err);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Helper to determine if a request is overdue / delayed
  const getDelayInfo = (req: SampleRequest) => {
    if (req.status === 'Arrived') {
      if (req.expectedArrivalDate && req.actualArrivalDate) {
        const exp = new Date(req.expectedArrivalDate).getTime();
        const act = new Date(req.actualArrivalDate).getTime();
        if (act > exp) {
          const diffDays = Math.ceil((act - exp) / (1000 * 60 * 60 * 24));
          return { isDelayed: true, diffDays, label: isAr ? `تأخرت ${diffDays} يوم عند الوصول` : `Delayed ${diffDays}d on arrival` };
        }
      }
      return { isDelayed: false, diffDays: 0, label: isAr ? 'وصلت في الموعد' : 'Arrived on time' };
    }

    if (req.status === 'Rejected' || req.status === 'Cancelled') {
      return { isDelayed: false, diffDays: 0, label: isAr ? 'منتهية' : 'Closed' };
    }

    const checkDateStr = req.expectedArrivalDate || req.requiredDeliveryDate;
    if (!checkDateStr) {
      return { isDelayed: false, diffDays: 0, label: isAr ? 'جاري المتابعة' : 'In Progress' };
    }

    const targetDate = new Date(checkDateStr).setHours(23, 59, 59, 999);
    const now = new Date().getTime();

    if (now > targetDate) {
      const diffDays = Math.ceil((now - targetDate) / (1000 * 60 * 60 * 24));
      return { isDelayed: true, diffDays, label: isAr ? `متأخرة ${diffDays} يوم` : `Delayed ${diffDays}d` };
    }

    // Near due (within 48 hours)
    const hoursLeft = Math.ceil((targetDate - now) / (1000 * 60 * 60));
    if (hoursLeft <= 48) {
      return { isDelayed: false, isNearDue: true, diffDays: 0, label: isAr ? `متبقي ${Math.max(1, Math.round(hoursLeft / 24))} يوم` : `${Math.max(1, Math.round(hoursLeft / 24))}d left` };
    }

    return { isDelayed: false, diffDays: 0, label: isAr ? 'في الموعد' : 'On track' };
  };

  // Helper to generate next Request Number: SR-YYYY-XXXX
  const generateNextRequestNumber = () => {
    const year = new Date().getFullYear();
    const countThisYear = requests.filter(r => r.requestNumber?.startsWith(`SR-${year}`)).length;
    const nextSeq = String(countThisYear + 1).padStart(4, '0');
    return `SR-${year}-${nextSeq}`;
  };

  // Open Create Request Modal
  const openCreateModal = () => {
    setSalesForm({
      customerName: '',
      productName: '',
      requestedQuantity: '',
      reasonForRequest: '',
      requiredDeliveryDate: '',
      salesResponsibleName: user.displayName || user.username,
      salesNotes: '',
    });
    setShowCreateModal(true);
  };

  // Submit Create Request (Sales)
  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!salesForm.customerName.trim() || !salesForm.productName.trim() || !salesForm.requiredDeliveryDate) {
      notifyUser(isAr ? 'يرجى استيفاء الحقول الإلزامية للطلب' : 'Please fill required fields', true);
      return;
    }

    const now = new Date().toISOString();
    const reqNumber = generateNextRequestNumber();

    const initialTimelineEvent: SampleRequestTimelineEvent = {
      id: `evt-${Date.now()}`,
      timestamp: now,
      userId: user.uid,
      userName: user.displayName || user.username,
      userRole: user.role,
      department: 'Sales',
      action: isAr ? 'إنشاء طلب العينة وتحويله للجودة' : 'Created Sample Request and forwarded to Quality',
      actionType: 'created',
      statusBefore: 'New Request',
      statusAfter: 'Pending Quality',
      notes: salesForm.salesNotes || (isAr ? 'تم إنشاء الطلب بنجاح' : 'Request created successfully')
    };

    const newRequest: SampleRequest = {
      id: `req-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      requestNumber: reqNumber,
      status: 'Pending Quality',
      currentDepartment: 'Quality',
      requestDate: now,
      customerName: salesForm.customerName.trim(),
      productName: salesForm.productName.trim(),
      requestedQuantity: salesForm.requestedQuantity.trim() || '1 عينة',
      reasonForRequest: salesForm.reasonForRequest.trim(),
      requiredDeliveryDate: salesForm.requiredDeliveryDate,
      salesResponsibleId: user.uid,
      salesResponsibleName: salesForm.salesResponsibleName,
      salesNotes: salesForm.salesNotes,
      qualityReceivedAt: now,
      timeline: [initialTimelineEvent],
      createdAt: now,
      lastUpdatedAt: now,
      updatedBy: user.displayName || user.username
    };

    try {
      await storageService.saveSampleRequest(newRequest);
      notifyUser(isAr ? `تم إنشاء طلب العينة بنجاح برقم ${reqNumber}` : `Sample request ${reqNumber} created`, false);
      setShowCreateModal(false);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'حدث خطأ أثناء حفظ الطلب' : 'Error saving request', true);
    }
  };

  // Open Edit Returned Request Modal (Sales)
  const openEditSalesModal = (req: SampleRequest) => {
    setSelectedRequest(req);
    setSalesForm({
      customerName: req.customerName,
      productName: req.productName,
      requestedQuantity: req.requestedQuantity,
      reasonForRequest: req.reasonForRequest,
      requiredDeliveryDate: req.requiredDeliveryDate,
      salesResponsibleName: req.salesResponsibleName,
      salesNotes: req.salesNotes || '',
    });
    setShowEditSalesModal(true);
  };

  // Submit Resend from Sales after modifications
  const handleResubmitSales = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;

    const now = new Date().toISOString();
    const event: SampleRequestTimelineEvent = {
      id: `evt-${Date.now()}`,
      timestamp: now,
      userId: user.uid,
      userName: user.displayName || user.username,
      userRole: user.role,
      department: 'Sales',
      action: isAr ? 'استكمال التعديلات وإعادة الإرسال لإدارة الجودة' : 'Updated data and resubmitted to Quality',
      actionType: 'updated',
      statusBefore: selectedRequest.status,
      statusAfter: 'Pending Quality',
      notes: salesForm.salesNotes || (isAr ? 'تم تعديل البيانات المطلوبة' : 'Updated requested details')
    };

    const updated: SampleRequest = {
      ...selectedRequest,
      customerName: salesForm.customerName.trim(),
      productName: salesForm.productName.trim(),
      requestedQuantity: salesForm.requestedQuantity.trim(),
      reasonForRequest: salesForm.reasonForRequest.trim(),
      requiredDeliveryDate: salesForm.requiredDeliveryDate,
      salesNotes: salesForm.salesNotes,
      status: 'Pending Quality',
      currentDepartment: 'Quality',
      resubmittedAt: now,
      qualityReceivedAt: now,
      lastUpdatedAt: now,
      updatedBy: user.displayName || user.username,
      timeline: [event, ...selectedRequest.timeline]
    };

    try {
      await storageService.saveSampleRequest(updated);
      notifyUser(isAr ? 'تم إعادة إرسال الطلب للجودة بنجاح' : 'Resubmitted to Quality', false);
      setShowEditSalesModal(false);
      setSelectedRequest(null);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'فشل تحديث الطلب' : 'Failed to update request', true);
    }
  };

  // Open Quality Review Modal
  const openQualityModal = (req: SampleRequest) => {
    setSelectedRequest(req);
    setQualityForm({
      requiredSpecifications: req.requiredSpecifications || '',
      qualityRequirements: req.qualityRequirements || '',
      approvedSampleQuantity: req.approvedSampleQuantity || req.requestedQuantity || '1 عينة',
      sampleType: req.sampleType || 'عينة خام (Raw Material)',
      qualityNotes: req.qualityNotes || '',
      qualityDecision: 'Approved',
      returnReason: '',
    });
    setShowQualityModal(true);
  };

  // Submit Quality Decision
  const handleQualitySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;

    const now = new Date().toISOString();
    let nextStatus: SampleRequestStatus = 'Quality Approved';
    let nextDept: SampleDepartment = 'Procurement';
    let actionDesc = isAr ? 'اعتماد مواصفات الجودة وتحويل الطلب للمشتريات' : 'Quality Approved and transferred to Procurement';
    let actionType: any = 'quality_approved';

    if (qualityForm.qualityDecision === 'Modification Requested') {
      if (!qualityForm.returnReason.trim()) {
        notifyUser(isAr ? 'يرجى توضيح سبب الإرجاع للمبيعات' : 'Please provide reason for return to sales', true);
        return;
      }
      nextStatus = 'Returned to Sales';
      nextDept = 'Sales';
      actionDesc = isAr ? `إرجاع للمبيعات للتعديل: ${qualityForm.returnReason}` : `Returned to Sales: ${qualityForm.returnReason}`;
      actionType = 'returned_to_sales';
    } else if (qualityForm.qualityDecision === 'Rejected') {
      nextStatus = 'Rejected';
      nextDept = 'Quality';
      actionDesc = isAr ? `رفض الطلب بواسطة الجودة: ${qualityForm.qualityNotes}` : `Rejected by Quality: ${qualityForm.qualityNotes}`;
      actionType = 'quality_rejected';
    } else {
      nextStatus = 'Pending Procurement';
      nextDept = 'Procurement';
    }

    const event: SampleRequestTimelineEvent = {
      id: `evt-${Date.now()}`,
      timestamp: now,
      userId: user.uid,
      userName: user.displayName || user.username,
      userRole: user.role,
      department: 'Quality',
      action: actionDesc,
      actionType,
      statusBefore: selectedRequest.status,
      statusAfter: nextStatus,
      notes: qualityForm.qualityNotes || qualityForm.returnReason || ''
    };

    const updated: SampleRequest = {
      ...selectedRequest,
      status: nextStatus,
      currentDepartment: nextDept,
      qualityReviewDate: now,
      requiredSpecifications: qualityForm.requiredSpecifications,
      qualityRequirements: qualityForm.qualityRequirements,
      approvedSampleQuantity: qualityForm.approvedSampleQuantity,
      sampleType: qualityForm.sampleType,
      qualityDecision: qualityForm.qualityDecision,
      qualityNotes: qualityForm.qualityNotes,
      qualityResponsibleId: user.uid,
      qualityResponsibleName: user.displayName || user.username,
      returnReason: qualityForm.qualityDecision === 'Modification Requested' ? qualityForm.returnReason : selectedRequest.returnReason,
      returnedAt: qualityForm.qualityDecision === 'Modification Requested' ? now : selectedRequest.returnedAt,
      procurementReceivedAt: nextStatus === 'Pending Procurement' ? now : selectedRequest.procurementReceivedAt,
      lastUpdatedAt: now,
      updatedBy: user.displayName || user.username,
      timeline: [event, ...selectedRequest.timeline]
    };

    try {
      await storageService.saveSampleRequest(updated);
      notifyUser(isAr ? `تم تحديث قرار الجودة: ${actionDesc}` : `Quality decision saved`, false);
      setShowQualityModal(false);
      setSelectedRequest(null);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'فشل حفظ قرار الجودة' : 'Failed to save quality decision', true);
    }
  };

  // Open Procurement Confirmation Modal
  const openProcurementModal = (req: SampleRequest) => {
    setSelectedRequest(req);
    setProcurementForm({
      supplierName: req.supplierName || '',
      supplierConfirmationDate: req.supplierConfirmationDate || new Date().toISOString().split('T')[0],
      expectedArrivalDate: req.expectedArrivalDate || '',
      purchaseOrderNumber: req.purchaseOrderNumber || '',
      procurementNotes: req.procurementNotes || '',
      procurementConfirmation: true,
    });
    setShowProcurementModal(true);
  };

  // Submit Procurement Confirmation & ETA
  const handleProcurementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;

    if (!procurementForm.supplierName.trim() || !procurementForm.expectedArrivalDate) {
      notifyUser(isAr ? 'يرجى تسجيل اسم المورد وموعد الوصول المتوقع' : 'Please provide supplier name and expected arrival date', true);
      return;
    }

    const now = new Date().toISOString();
    const event: SampleRequestTimelineEvent = {
      id: `evt-${Date.now()}`,
      timestamp: now,
      userId: user.uid,
      userName: user.displayName || user.username,
      userRole: user.role,
      department: 'Procurement',
      action: isAr 
        ? `تأكيد طلب التوريد من المورد (${procurementForm.supplierName}) وتحديد موعد الوصول المتوقع (${procurementForm.expectedArrivalDate})` 
        : `Confirmed with supplier (${procurementForm.supplierName}) with ETA (${procurementForm.expectedArrivalDate})`,
      actionType: 'procurement_confirmed',
      statusBefore: selectedRequest.status,
      statusAfter: 'In Progress',
      notes: procurementForm.procurementNotes || (isAr ? 'تم تأكيد التوريد وجاري المتابعة' : 'Procurement confirmed and in transit')
    };

    const updated: SampleRequest = {
      ...selectedRequest,
      status: 'In Progress',
      currentDepartment: 'Procurement',
      supplierName: procurementForm.supplierName.trim(),
      supplierConfirmationDate: procurementForm.supplierConfirmationDate,
      expectedArrivalDate: procurementForm.expectedArrivalDate,
      purchaseOrderNumber: procurementForm.purchaseOrderNumber.trim(),
      procurementConfirmation: procurementForm.procurementConfirmation,
      procurementNotes: procurementForm.procurementNotes,
      procurementResponsibleId: user.uid,
      procurementResponsibleName: user.displayName || user.username,
      lastUpdatedAt: now,
      updatedBy: user.displayName || user.username,
      timeline: [event, ...selectedRequest.timeline]
    };

    try {
      await storageService.saveSampleRequest(updated);
      notifyUser(isAr ? 'تم تأكيد المشتريات وموعد وصول العينة' : 'Procurement confirmed successfully', false);
      setShowProcurementModal(false);
      setSelectedRequest(null);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'فشل حفظ بيانات المشتريات' : 'Failed to save procurement details', true);
    }
  };

  // Open Arrival Confirmation Modal
  const openArrivalModal = (req: SampleRequest) => {
    setSelectedRequest(req);
    setArrivalForm({
      actualArrivalDate: new Date().toISOString().split('T')[0],
      receivedQuantity: req.approvedSampleQuantity || req.requestedQuantity || '',
      deliveryNotes: req.deliveryNotes || '',
      arrivalConfirmed: true,
    });
    setShowArrivalModal(true);
  };

  // Submit Actual Arrival Confirmation
  const handleArrivalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;

    if (!arrivalForm.actualArrivalDate || !arrivalForm.receivedQuantity.trim()) {
      notifyUser(isAr ? 'يرجى تسجيل تاريخ الوصول الفعلي والكمية المستلمة' : 'Please provide actual arrival date and received quantity', true);
      return;
    }

    const now = new Date().toISOString();
    const event: SampleRequestTimelineEvent = {
      id: `evt-${Date.now()}`,
      timestamp: now,
      userId: user.uid,
      userName: user.displayName || user.username,
      userRole: user.role,
      department: 'Procurement',
      action: isAr 
        ? `تأكيد وصول العينة فعلياً بكمية (${arrivalForm.receivedQuantity}) وإشعار المبيعات والجودة` 
        : `Confirmed actual arrival of sample (${arrivalForm.receivedQuantity}) and notified Sales & Quality`,
      actionType: 'arrived',
      statusBefore: selectedRequest.status,
      statusAfter: 'Arrived',
      notes: arrivalForm.deliveryNotes || (isAr ? 'وصلت العينة وتم استلامها بحالة جيدة' : 'Sample arrived and received in good condition')
    };

    const updated: SampleRequest = {
      ...selectedRequest,
      status: 'Arrived',
      currentDepartment: 'Procurement',
      actualArrivalDate: arrivalForm.actualArrivalDate,
      receivedQuantity: arrivalForm.receivedQuantity.trim(),
      arrivalConfirmed: arrivalForm.arrivalConfirmed,
      arrivalConfirmedAt: now,
      arrivalConfirmedBy: user.uid,
      arrivalConfirmedByName: user.displayName || user.username,
      deliveryNotes: arrivalForm.deliveryNotes,
      lastUpdatedAt: now,
      updatedBy: user.displayName || user.username,
      timeline: [event, ...selectedRequest.timeline]
    };

    try {
      await storageService.saveSampleRequest(updated);
      notifyUser(isAr ? `تم تأكيد وصول العينة بنجاح برقم ${selectedRequest.requestNumber}!` : `Sample ${selectedRequest.requestNumber} confirmed as arrived!`, false);
      setShowArrivalModal(false);
      setSelectedRequest(null);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'فشل تأكيد وصول العينة' : 'Failed to confirm arrival', true);
    }
  };

  // Open Delay Log Modal
  const openDelayLogModal = (req: SampleRequest) => {
    setSelectedRequest(req);
    const delayInfo = getDelayInfo(req);
    setDelayForm({
      responsibleParty: 'Supplier',
      reason: isAr ? `تأخر توريد العينة عن الموعد المحدد بمقدار ${delayInfo.diffDays || 1} يوم` : `Sample delayed by ${delayInfo.diffDays || 1} days`,
      correctiveAction: '',
    });
    setShowDelayLogModal(true);
  };

  // Submit Delay Log
  const handleDelayLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;

    if (!delayForm.reason.trim()) {
      notifyUser(isAr ? 'يرجى تسجيل سبب التأخير' : 'Please enter delay reason', true);
      return;
    }

    const now = new Date().toISOString();
    const delayInfo = getDelayInfo(selectedRequest);
    const partyArMap: Record<DelayParty, string> = {
      Supplier: 'المورد',
      Procurement: 'المشتريات',
      Quality: 'الجودة',
      Sales: 'المبيعات',
      'Incomplete Info': 'نقص بيانات ومواصفات',
      Logistics: 'شحن ونقل',
      Other: 'أسباب أخرى'
    };

    const newDelayLog: SampleRequestDelayLog = {
      id: `delay-${Date.now()}`,
      loggedAt: now,
      loggedBy: user.uid,
      loggedByName: user.displayName || user.username,
      responsibleParty: delayForm.responsibleParty,
      responsiblePartyAr: partyArMap[delayForm.responsibleParty] || delayForm.responsibleParty,
      delayDurationDays: delayInfo.diffDays || 1,
      reason: delayForm.reason.trim(),
      correctiveAction: delayForm.correctiveAction.trim() || undefined
    };

    const event: SampleRequestTimelineEvent = {
      id: `evt-${Date.now()}`,
      timestamp: now,
      userId: user.uid,
      userName: user.displayName || user.username,
      userRole: user.role,
      department: (currentDeptView !== 'All' ? currentDeptView : 'Procurement') as SampleDepartment,
      action: isAr 
        ? `تسجيل سبب التأخير: المسؤول (${partyArMap[delayForm.responsibleParty]}) - ${delayForm.reason}` 
        : `Logged delay cause: Responsible (${delayForm.responsibleParty}) - ${delayForm.reason}`,
      actionType: 'delay_logged',
      statusBefore: selectedRequest.status,
      statusAfter: selectedRequest.status,
      notes: delayForm.correctiveAction ? (isAr ? `الإجراء التصحيحي: ${delayForm.correctiveAction}` : `Action: ${delayForm.correctiveAction}`) : undefined
    };

    const updated: SampleRequest = {
      ...selectedRequest,
      isDelayed: true,
      delayDays: delayInfo.diffDays || 1,
      delayLogs: [newDelayLog, ...(selectedRequest.delayLogs || [])],
      lastUpdatedAt: now,
      updatedBy: user.displayName || user.username,
      timeline: [event, ...selectedRequest.timeline]
    };

    try {
      await storageService.saveSampleRequest(updated);
      notifyUser(isAr ? 'تم تسجيل سبب التأخير والمسؤول بنجاح' : 'Delay log recorded', false);
      setShowDelayLogModal(false);
      setSelectedRequest(null);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'فشل تسجيل التأخير' : 'Failed to record delay log', true);
    }
  };

  // Save Performance Targets (Admin)
  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await storageService.saveSampleRequestTargets(targets);
      notifyUser(isAr ? 'تم حفظ المستهدفات الزمنية بنجاح' : 'Performance targets updated', false);
      setShowTargetsModal(false);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'فشل حفظ المستهدفات' : 'Failed to save targets', true);
    }
  };

  // Filtered requests computation
  const filteredRequests = useMemo(() => {
    return requests.filter(req => {
      // Department simulator / active role filter
      if (currentDeptView === 'Sales') {
        // Sales views requests they initiated, or returned to them
        if (statusFilter === 'ALL' && req.status === 'Cancelled') return false;
      } else if (currentDeptView === 'Quality') {
        // Quality views Pending Quality or Quality Approved/Rejected
        if (statusFilter === 'ALL' && !['Pending Quality', 'Quality Approved', 'Returned to Sales', 'Rejected'].includes(req.status)) {
          // allow browsing but default can prioritize
        }
      } else if (currentDeptView === 'Procurement') {
        // Procurement views Pending Procurement, In Progress, Arrived
        if (statusFilter === 'ALL' && !['Pending Procurement', 'Procurement Confirmed', 'In Progress', 'Arrived'].includes(req.status)) {
          // allow browsing
        }
      }

      // Status filter
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'PENDING_QUALITY' && req.status !== 'Pending Quality') return false;
        if (statusFilter === 'RETURNED' && req.status !== 'Returned to Sales') return false;
        if (statusFilter === 'PENDING_PROCUREMENT' && req.status !== 'Pending Procurement') return false;
        if (statusFilter === 'IN_PROGRESS' && !['In Progress', 'Procurement Confirmed'].includes(req.status)) return false;
        if (statusFilter === 'ARRIVED' && req.status !== 'Arrived') return false;
        if (statusFilter === 'REJECTED_CANCELLED' && !['Rejected', 'Cancelled'].includes(req.status)) return false;
      }

      // Delay filter
      if (delayFilter !== 'ALL') {
        const delayInfo = getDelayInfo(req);
        if (delayFilter === 'DELAYED' && !delayInfo.isDelayed) return false;
        if (delayFilter === 'ON_TIME' && (delayInfo.isDelayed || req.status === 'Arrived')) return false;
        if (delayFilter === 'ARRIVED' && req.status !== 'Arrived') return false;
      }

      // Date Range filter
      if (dateFrom) {
        const reqDate = req.requestDate.split('T')[0];
        if (reqDate < dateFrom) return false;
      }
      if (dateTo) {
        const reqDate = req.requestDate.split('T')[0];
        if (reqDate > dateTo) return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match = 
          req.requestNumber.toLowerCase().includes(q) ||
          req.customerName.toLowerCase().includes(q) ||
          req.productName.toLowerCase().includes(q) ||
          (req.supplierName && req.supplierName.toLowerCase().includes(q)) ||
          req.salesResponsibleName.toLowerCase().includes(q) ||
          (req.qualityResponsibleName && req.qualityResponsibleName.toLowerCase().includes(q)) ||
          (req.procurementResponsibleName && req.procurementResponsibleName.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    });
  }, [requests, currentDeptView, statusFilter, delayFilter, dateFrom, dateTo, searchQuery]);

  // Overall KPIs calculation
  const stats = useMemo(() => {
    const total = requests.length;
    const pendingQuality = requests.filter(r => r.status === 'Pending Quality').length;
    const returnedToSales = requests.filter(r => r.status === 'Returned to Sales').length;
    const pendingProcurement = requests.filter(r => r.status === 'Pending Procurement').length;
    const inProgress = requests.filter(r => ['In Progress', 'Procurement Confirmed'].includes(r.status)).length;
    const arrived = requests.filter(r => r.status === 'Arrived').length;
    const delayed = requests.filter(r => getDelayInfo(r).isDelayed).length;
    const rejectedOrCancelled = requests.filter(r => ['Rejected', 'Cancelled'].includes(r.status)).length;

    // Calculate on-time percentage
    const evaluatedArrivals = requests.filter(r => r.status === 'Arrived');
    let onTimeArrivalsCount = 0;
    let totalCycleDaysSum = 0;

    evaluatedArrivals.forEach(r => {
      const delayInfo = getDelayInfo(r);
      if (!delayInfo.isDelayed) onTimeArrivalsCount++;
      if (r.actualArrivalDate && r.requestDate) {
        const start = new Date(r.requestDate).getTime();
        const end = new Date(r.actualArrivalDate).getTime();
        const days = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
        totalCycleDaysSum += days;
      }
    });

    const onTimeRate = evaluatedArrivals.length > 0 
      ? Math.round((onTimeArrivalsCount / evaluatedArrivals.length) * 100) 
      : 100;

    const avgCycleDays = evaluatedArrivals.length > 0 
      ? (totalCycleDaysSum / evaluatedArrivals.length).toFixed(1) 
      : '0.0';

    return {
      total,
      pendingQuality,
      returnedToSales,
      pendingProcurement,
      inProgress,
      arrived,
      delayed,
      rejectedOrCancelled,
      onTimeRate,
      avgCycleDays
    };
  }, [requests]);

  // Export to Excel handler
  const handleExportToExcel = () => {
    try {
      const exportData = filteredRequests.map(r => {
        const delayInfo = getDelayInfo(r);
        return {
          'رقم الطلب': r.requestNumber,
          'تاريخ الطلب': r.requestDate ? r.requestDate.split('T')[0] : '',
          'اسم العميل': r.customerName,
          'اسم المنتج': r.productName,
          'الكمية المطلوبة': r.requestedQuantity,
          'الغرض من الطلب': r.reasonForRequest,
          'الموعد المطلوب للمبيعات': r.requiredDeliveryDate,
          'مسؤول المبيعات': r.salesResponsibleName,
          'الحالة الحالية': r.status,
          'الإدارة المعنية': r.currentDepartment,
          'مواصفات الجودة المطلوبة': r.requiredSpecifications || '',
          'اشتراطات الجودة': r.qualityRequirements || '',
          'نوع العينة': r.sampleType || '',
          'كمية العينة المعتمدة': r.approvedSampleQuantity || '',
          'مسؤول الجودة': r.qualityResponsibleName || '',
          'اسم المورد': r.supplierName || '',
          'موعد الوصول المتوقع (ETA)': r.expectedArrivalDate || '',
          'رقم أمر الشراء (PO)': r.purchaseOrderNumber || '',
          'مسؤول المشتريات': r.procurementResponsibleName || '',
          'تاريخ الوصول الفعلي': r.actualArrivalDate || '',
          'الكمية المستلمة': r.receivedQuantity || '',
          'موقف التأخير': delayInfo.label,
          'أسباب التأخير المسجلة': (r.delayLogs || []).map(d => `[${d.responsiblePartyAr}]: ${d.reason}`).join(' | '),
          'ملاحظات عامة': [r.salesNotes, r.qualityNotes, r.procurementNotes, r.deliveryNotes].filter(Boolean).join(' | ')
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(exportData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'طلبات العينات');
      XLSX.writeFile(workbook, `طلبات_العينات_${new Date().toISOString().split('T')[0]}.xlsx`);
      notifyUser(isAr ? 'تم تصدير ملف الإكسيل بنجاح' : 'Exported to Excel successfully', false);
    } catch (err) {
      console.error(err);
      notifyUser(isAr ? 'فشل تصدير ملف الإكسيل' : 'Failed to export to Excel', true);
    }
  };

  // Status color badges
  const getStatusBadge = (status: SampleRequestStatus) => {
    switch (status) {
      case 'New Request':
      case 'Pending Quality':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
            <Clock size={12} />
            {isAr ? 'بانتظار الجودة' : 'Pending Quality'}
          </span>
        );
      case 'Quality Approved':
      case 'Pending Procurement':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
            <ShieldCheck size={12} />
            {isAr ? 'بانتظار المشتريات' : 'Pending Procurement'}
          </span>
        );
      case 'Returned to Sales':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30">
            <RotateCcw size={12} />
            {isAr ? 'مرتجع للمبيعات للتعديل' : 'Returned to Sales'}
          </span>
        );
      case 'Procurement Confirmed':
      case 'In Progress':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
            <Truck size={12} />
            {isAr ? 'جاري التوريد (مؤكد)' : 'In Progress'}
          </span>
        );
      case 'Arrived':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <PackageCheck size={12} />
            {isAr ? 'وصلت العينة' : 'Arrived'}
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            <XCircle size={12} />
            {isAr ? 'مرفوض' : 'Rejected'}
          </span>
        );
      case 'Cancelled':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border border-zinc-500/30">
            <X size={12} />
            {isAr ? 'ملغي' : 'Cancelled'}
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Top Header Card */}
      <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 shrink-0">
              <FlaskConical size={30} />
            </div>
            <div>
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-2xl md:text-3xl font-black text-zinc-900 dark:text-white tracking-tight">
                  {isAr ? 'إدارة طلبات العينات' : 'Sample Request Management'}
                </h1>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  {isAr ? 'نظام متكامل' : 'Workflow ERP'}
                </span>
              </div>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl leading-relaxed">
                {isAr 
                  ? 'دورة إلكترونية موحدة تربط المبيعات، الجودة، والمشتريات لتوثيق وتأكيد وتتبع وصول العينات بدقة وقياس كفاءة التنفيذ وتحديد أسباب التأخير.' 
                  : 'End-to-end sample requests workflow connecting Sales, Quality, and Procurement to track sample delivery on-time.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* New Sample Request Button (Sales/Admin) */}
            {(isSalesUser || isAdmin) && (
              <button
                onClick={openCreateModal}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition-all active:scale-95 text-sm"
              >
                <Plus size={18} />
                {isAr ? 'طلب عينة جديد' : 'New Sample Request'}
              </button>
            )}

            {/* Export to Excel */}
            <button
              onClick={handleExportToExcel}
              className="px-4 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold flex items-center gap-2 transition-all active:scale-95 text-sm"
            >
              <FileSpreadsheet size={18} className="text-emerald-600 dark:text-emerald-400" />
              {isAr ? 'تصدير إكسيل' : 'Export Excel'}
            </button>

            {/* Targets Settings (Admin) */}
            {isAdmin && (
              <button
                onClick={() => setShowTargetsModal(true)}
                className="p-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-all active:scale-95"
                title={isAr ? 'إعدادات المستهدفات الزمنية' : 'Performance Targets'}
              >
                <Sliders size={18} />
              </button>
            )}

            {/* Refresh */}
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="p-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-all active:scale-95"
              title={isAr ? 'تحديث البيانات' : 'Refresh'}
            >
              <RefreshCw size={18} className={isRefreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Role Switcher / Simulator bar */}
        <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
              <User size={14} />
              {isAr ? 'محاكاة الدور / عرض الإدارة:' : 'Department View / Simulator:'}
            </span>
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl">
              {(['All', 'Sales', 'Quality', 'Procurement'] as const).map((dept) => {
                const labelMap = {
                  All: isAr ? 'عرض الإدارة العامة' : 'All Departments',
                  Sales: isAr ? 'المبيعات' : 'Sales',
                  Quality: isAr ? 'الجودة' : 'Quality',
                  Procurement: isAr ? 'المشتريات' : 'Procurement',
                };
                const isSelected = currentDeptView === dept;
                return (
                  <button
                    key={dept}
                    onClick={() => setCurrentDeptView(dept)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      isSelected
                        ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {labelMap[dept]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              {isAr ? 'مستهدف الدورة:' : 'Target Cycle:'} <strong className="text-zinc-800 dark:text-zinc-200">{targets.totalCycleDays} {isAr ? 'أيام' : 'days'}</strong>
            </span>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              {isAr ? 'مراجعة الجودة:' : 'Quality SLA:'} <strong className="text-zinc-800 dark:text-zinc-200">{targets.qualityReviewHours} {isAr ? 'ساعة' : 'hrs'}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* Total */}
        <div 
          onClick={() => setStatusFilter('ALL')}
          className={`cursor-pointer bg-white dark:bg-zinc-900 rounded-2xl p-4 border transition-all ${
            statusFilter === 'ALL' 
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md' 
              : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
          }`}
        >
          <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs font-medium">
            <span>{isAr ? 'إجمالي الطلبات' : 'Total Requests'}</span>
            <FlaskConical size={16} className="text-zinc-400" />
          </div>
          <div className="text-2xl font-black text-zinc-900 dark:text-white mt-2">
            {stats.total}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {isAr ? 'كافة طلبات العينات' : 'All time samples'}
          </div>
        </div>

        {/* Pending Quality */}
        <div 
          onClick={() => setStatusFilter('PENDING_QUALITY')}
          className={`cursor-pointer bg-white dark:bg-zinc-900 rounded-2xl p-4 border transition-all ${
            statusFilter === 'PENDING_QUALITY' 
              ? 'border-amber-500 ring-2 ring-amber-500/20 shadow-md' 
              : 'border-zinc-200 dark:border-zinc-800 hover:border-amber-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 text-xs font-semibold">
            <span>{isAr ? 'بانتظار الجودة' : 'Pending Quality'}</span>
            <Clock size={16} />
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-2">
            {stats.pendingQuality}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {stats.returnedToSales > 0 ? `${stats.returnedToSales} ${isAr ? 'مرتجع للمبيعات' : 'returned'}` : (isAr ? 'مطلوب تحديد المواصفات' : 'Specs pending')}
          </div>
        </div>

        {/* Pending Procurement */}
        <div 
          onClick={() => setStatusFilter('PENDING_PROCUREMENT')}
          className={`cursor-pointer bg-white dark:bg-zinc-900 rounded-2xl p-4 border transition-all ${
            statusFilter === 'PENDING_PROCUREMENT' 
              ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-md' 
              : 'border-zinc-200 dark:border-zinc-800 hover:border-blue-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-blue-600 dark:text-blue-400 text-xs font-semibold">
            <span>{isAr ? 'بانتظار المشتريات' : 'Procurement Pending'}</span>
            <ShieldCheck size={16} />
          </div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-2">
            {stats.pendingProcurement}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {isAr ? 'معتمدة ومطلوب المورد' : 'Supplier needed'}
          </div>
        </div>

        {/* In Progress / Confirmed */}
        <div 
          onClick={() => setStatusFilter('IN_PROGRESS')}
          className={`cursor-pointer bg-white dark:bg-zinc-900 rounded-2xl p-4 border transition-all ${
            statusFilter === 'IN_PROGRESS' 
              ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-md' 
              : 'border-zinc-200 dark:border-zinc-800 hover:border-indigo-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400 text-xs font-semibold">
            <span>{isAr ? 'جاري التوريد' : 'In Transit'}</span>
            <Truck size={16} />
          </div>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-2">
            {stats.inProgress}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {isAr ? 'مؤكدة وبانتظار الوصول' : 'Confirmed with ETA'}
          </div>
        </div>

        {/* Arrived */}
        <div 
          onClick={() => setStatusFilter('ARRIVED')}
          className={`cursor-pointer bg-white dark:bg-zinc-900 rounded-2xl p-4 border transition-all ${
            statusFilter === 'ARRIVED' 
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md' 
              : 'border-zinc-200 dark:border-zinc-800 hover:border-emerald-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
            <span>{isAr ? 'وصلت العينات' : 'Arrived'}</span>
            <PackageCheck size={16} />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
            {stats.arrived}
          </div>
          <div className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 font-bold mt-1">
            {stats.onTimeRate}% {isAr ? 'في الموعد' : 'on time'}
          </div>
        </div>

        {/* Delayed */}
        <div 
          onClick={() => setDelayFilter(delayFilter === 'DELAYED' ? 'ALL' : 'DELAYED')}
          className={`cursor-pointer bg-white dark:bg-zinc-900 rounded-2xl p-4 border transition-all ${
            delayFilter === 'DELAYED' 
              ? 'border-rose-500 ring-2 ring-rose-500/20 shadow-md' 
              : 'border-zinc-200 dark:border-zinc-800 hover:border-rose-500/40'
          }`}
        >
          <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 text-xs font-semibold">
            <span>{isAr ? 'طلبات متأخرة' : 'Delayed'}</span>
            <AlertTriangle size={16} />
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2">
            {stats.delayed}
          </div>
          <div className="text-[11px] text-rose-500 font-bold mt-1">
            {isAr ? 'تجاوزت الموعد المحدد' : 'Overdue SLA'}
          </div>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 md:p-5 border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-4">
        {/* Search input */}
        <div className="relative w-full lg:w-96">
          <Search size={18} className="absolute top-1/2 -translate-y-1/2 right-3 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'بحث برقم الطلب، العميل، المنتج، المورد، المسؤول...' : 'Search by #, customer, product, supplier...'}
            className="w-full pr-10 pl-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-zinc-900 dark:text-white"
          />
        </div>

        {/* Filters and Date Picker */}
        <div className="flex items-center gap-2.5 flex-wrap w-full lg:w-auto">
          {/* Status Quick Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 focus:outline-none"
          >
            <option value="ALL">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
            <option value="PENDING_QUALITY">{isAr ? 'بانتظار الجودة' : 'Pending Quality'}</option>
            <option value="RETURNED">{isAr ? 'مرتجعة للمبيعات' : 'Returned to Sales'}</option>
            <option value="PENDING_PROCUREMENT">{isAr ? 'بانتظار المشتريات' : 'Pending Procurement'}</option>
            <option value="IN_PROGRESS">{isAr ? 'جاري التوريد (مؤكدة)' : 'In Progress'}</option>
            <option value="ARRIVED">{isAr ? 'وصلت العينات' : 'Arrived'}</option>
            <option value="REJECTED_CANCELLED">{isAr ? 'مرفوضة أو ملغاة' : 'Rejected / Cancelled'}</option>
          </select>

          {/* Delay Filter */}
          <select
            value={delayFilter}
            onChange={(e: any) => setDelayFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 focus:outline-none"
          >
            <option value="ALL">{isAr ? 'موقف الالتزام (الكل)' : 'All Delays'}</option>
            <option value="DELAYED">{isAr ? 'المتأخرة فقط ⚠️' : 'Delayed Only'}</option>
            <option value="ON_TIME">{isAr ? 'في الموعد المحدد' : 'On Track'}</option>
            <option value="ARRIVED">{isAr ? 'المستلمة فعلياً' : 'Arrived'}</option>
          </select>

          {/* Date range inputs */}
          <div className="flex items-center gap-1.5 bg-zinc-50 dark:bg-zinc-800 px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700">
            <span className="text-[11px] font-bold text-zinc-400">{isAr ? 'من:' : 'From:'}</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-transparent text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none"
            />
            <span className="text-[11px] font-bold text-zinc-400">{isAr ? 'إلى:' : 'To:'}</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-transparent text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none"
            />
            {(dateFrom || dateTo) && (
              <button 
                onClick={() => { setDateFrom(''); setDateTo(''); }} 
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-xs"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* View mode toggle */}
          <div className="flex items-center p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl">
            <button
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'table' ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500'
              }`}
            >
              {isAr ? 'جدول' : 'Table'}
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'cards' ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500'
              }`}
            >
              {isAr ? 'بطاقات' : 'Cards'}
            </button>
            <button
              onClick={() => setViewMode('analytics')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'analytics' ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500'
              }`}
            >
              {isAr ? 'مؤشرات الأداء' : 'Analytics'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-12 border border-zinc-200 dark:border-zinc-800 text-center">
          <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-zinc-500">{isAr ? 'جاري تحميل سجل طلبات العينات...' : 'Loading sample requests...'}</p>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl p-12 border border-zinc-200 dark:border-zinc-800 text-center">
          <FlaskConical size={48} className="mx-auto text-zinc-300 dark:text-zinc-700 mb-3" />
          <h3 className="text-lg font-bold text-zinc-800 dark:text-zinc-200">
            {isAr ? 'لا توجد طلبات عينات تطابق الفلتر' : 'No sample requests found'}
          </h3>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
            {isAr ? 'يمكنك إنشاء طلب عينة جديد أو تغيير معايير البحث والتصفية لعرض النتائج.' : 'Create a new request or adjust filters.'}
          </p>
          {(isSalesUser || isAdmin) && (
            <button
              onClick={openCreateModal}
              className="mt-4 px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
            >
              <Plus size={16} />
              {isAr ? 'إضافة طلب عينة الآن' : 'Add Sample Request'}
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 dark:text-zinc-400 text-xs font-bold border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="px-4 py-3.5">{isAr ? 'رقم الطلب' : 'Req No'}</th>
                  <th className="px-4 py-3.5">{isAr ? 'تاريخ الطلب' : 'Date'}</th>
                  <th className="px-4 py-3.5">{isAr ? 'العميل' : 'Customer'}</th>
                  <th className="px-4 py-3.5">{isAr ? 'المنتج والكمية' : 'Product & Qty'}</th>
                  <th className="px-4 py-3.5">{isAr ? 'الحالة والمرحلة' : 'Status & Dept'}</th>
                  <th className="px-4 py-3.5">{isAr ? 'المورد والمواعيد' : 'Supplier & Dates'}</th>
                  <th className="px-4 py-3.5">{isAr ? 'موقف التأخير' : 'Delay Status'}</th>
                  <th className="px-4 py-3.5 text-center">{isAr ? 'إجراءات المرحلة' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs">
                {filteredRequests.map((req) => {
                  const delayInfo = getDelayInfo(req);
                  return (
                    <tr 
                      key={req.id} 
                      className={`hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors ${
                        delayInfo.isDelayed ? 'bg-rose-500/5' : ''
                      }`}
                    >
                      {/* Request Number */}
                      <td className="px-4 py-3.5 whitespace-nowrap font-mono font-black text-emerald-600 dark:text-emerald-400">
                        {req.requestNumber}
                      </td>

                      {/* Request Date */}
                      <td className="px-4 py-3.5 whitespace-nowrap text-zinc-500">
                        {req.requestDate ? req.requestDate.split('T')[0] : '-'}
                      </td>

                      {/* Customer */}
                      <td className="px-4 py-3.5 font-bold whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Building2 size={14} className="text-zinc-400 shrink-0" />
                          <span>{req.customerName}</span>
                        </div>
                      </td>

                      {/* Product & Quantity */}
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-zinc-900 dark:text-white">{req.productName}</div>
                        <div className="text-[11px] text-zinc-400">{req.requestedQuantity}</div>
                      </td>

                      {/* Status & Department */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="space-y-1">
                          {getStatusBadge(req.status)}
                          <div className="text-[10px] text-zinc-400 flex items-center gap-1">
                            <span>{isAr ? 'المسؤول:' : 'Resp:'}</span>
                            <span className="font-medium text-zinc-600 dark:text-zinc-300">
                              {req.currentDepartment === 'Quality'
                                ? (req.qualityResponsibleName || isAr ? 'إدارة الجودة' : 'Quality')
                                : req.currentDepartment === 'Procurement'
                                ? (req.procurementResponsibleName || isAr ? 'إدارة المشتريات' : 'Procurement')
                                : (req.salesResponsibleName || isAr ? 'إدارة المبيعات' : 'Sales')}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Supplier & Dates */}
                      <td className="px-4 py-3.5">
                        {req.supplierName ? (
                          <div className="font-semibold text-zinc-900 dark:text-white flex items-center gap-1">
                            <Truck size={12} className="text-zinc-400" />
                            {req.supplierName}
                          </div>
                        ) : (
                          <span className="text-zinc-400 text-[11px] italic">{isAr ? 'لم يحدد مورد' : 'No supplier'}</span>
                        )}
                        <div className="text-[11px] text-zinc-500 space-y-0.5 mt-0.5">
                          {req.expectedArrivalDate && (
                            <div>{isAr ? 'المتوقع:' : 'ETA:'} <strong className="text-zinc-700 dark:text-zinc-300">{req.expectedArrivalDate}</strong></div>
                          )}
                          {req.actualArrivalDate && (
                            <div className="text-emerald-600 dark:text-emerald-400 font-bold">
                              {isAr ? 'الفعلي:' : 'Actual:'} {req.actualArrivalDate}
                            </div>
                          )}
                          {!req.expectedArrivalDate && req.requiredDeliveryDate && (
                            <div>{isAr ? 'المطلوب:' : 'Needed:'} {req.requiredDeliveryDate}</div>
                          )}
                        </div>
                      </td>

                      {/* Delay Status */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {delayInfo.isDelayed ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                              <AlertTriangle size={12} />
                              {delayInfo.label}
                            </span>
                            {/* Delay Accountability Log trigger */}
                            <button
                              onClick={() => openDelayLogModal(req)}
                              className="block text-[10px] text-rose-600 underline font-medium hover:text-rose-700"
                            >
                              {isAr ? 'تسجيل سبب التأخير' : 'Log reason'}
                            </button>
                          </div>
                        ) : delayInfo.isNearDue ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-600 border border-amber-500/30">
                            <Clock size={12} />
                            {delayInfo.label}
                          </span>
                        ) : req.status === 'Arrived' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-600">
                            <CheckCircle2 size={12} />
                            {delayInfo.label}
                          </span>
                        ) : (
                          <span className="text-zinc-400 text-[11px] flex items-center gap-1">
                            <Check size={12} className="text-emerald-500" />
                            {isAr ? 'في الموعد' : 'On Track'}
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* View Full Details & Timeline */}
                          <button
                            onClick={() => { setSelectedRequest(req); setShowDetailsModal(true); }}
                            className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300"
                            title={isAr ? 'عرض التفاصيل والخط الزمني' : 'View Timeline & Details'}
                          >
                            <Eye size={15} />
                          </button>

                          {/* Stage 1: Edit Returned to Sales (Sales) */}
                          {req.status === 'Returned to Sales' && (isSalesUser || isAdmin) && (
                            <button
                              onClick={() => openEditSalesModal(req)}
                              className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-bold text-xs flex items-center gap-1"
                            >
                              <Edit3 size={13} />
                              {isAr ? 'تعديل وإعادة إرسال' : 'Resubmit'}
                            </button>
                          )}

                          {/* Stage 2: Quality Review (Quality) */}
                          {req.status === 'Pending Quality' && (isQualityUser || isAdmin) && (
                            <button
                              onClick={() => openQualityModal(req)}
                              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                            >
                              <ShieldCheck size={13} />
                              {isAr ? 'مراجعة ومواصفات' : 'Review Specs'}
                            </button>
                          )}

                          {/* Stage 3: Procurement Confirmation (Procurement) */}
                          {req.status === 'Pending Procurement' && (isProcurementUser || isAdmin) && (
                            <button
                              onClick={() => openProcurementModal(req)}
                              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                            >
                              <Truck size={13} />
                              {isAr ? 'تأكيد المشتريات' : 'Confirm'}
                            </button>
                          )}

                          {/* Stage 4: Arrival Confirmation (Procurement) */}
                          {['In Progress', 'Procurement Confirmed'].includes(req.status) && (isProcurementUser || isAdmin) && (
                            <button
                              onClick={() => openArrivalModal(req)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                            >
                              <PackageCheck size={13} />
                              {isAr ? 'تأكيد الوصول' : 'Confirm Arrival'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        /* CARDS / KANBAN-STYLE VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRequests.map((req) => {
            const delayInfo = getDelayInfo(req);
            return (
              <div 
                key={req.id}
                className="bg-white dark:bg-zinc-900 rounded-3xl p-5 border border-zinc-200 dark:border-zinc-800 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-zinc-800">
                    <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                      {req.requestNumber}
                    </span>
                    {getStatusBadge(req.status)}
                  </div>

                  <div className="mt-3.5 space-y-2">
                    <div>
                      <div className="text-xs text-zinc-400">{isAr ? 'العميل' : 'Customer'}</div>
                      <div className="font-bold text-zinc-900 dark:text-white text-base">{req.customerName}</div>
                    </div>

                    <div>
                      <div className="text-xs text-zinc-400">{isAr ? 'الصنف والكمية' : 'Item & Qty'}</div>
                      <div className="font-semibold text-zinc-800 dark:text-zinc-200 text-sm">
                        {req.productName} <span className="text-xs text-zinc-500">({req.requestedQuantity})</span>
                      </div>
                    </div>

                    {req.supplierName && (
                      <div className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300">
                        <Truck size={14} className="text-zinc-400" />
                        <span>{isAr ? 'المورد:' : 'Supplier:'} <strong>{req.supplierName}</strong></span>
                      </div>
                    )}

                    {/* Dates block */}
                    <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-zinc-500 border-t border-zinc-100 dark:border-zinc-800/60">
                      <div>
                        <span>{isAr ? 'تاريخ الطلب:' : 'Requested:'}</span>
                        <div className="font-medium text-zinc-700 dark:text-zinc-300">{req.requestDate ? req.requestDate.split('T')[0] : '-'}</div>
                      </div>
                      <div>
                        <span>{isAr ? 'الوصول المتوقع:' : 'ETA:'}</span>
                        <div className="font-bold text-zinc-800 dark:text-zinc-200">{req.expectedArrivalDate || req.requiredDeliveryDate || '-'}</div>
                      </div>
                    </div>

                    {/* Delay indicator */}
                    {delayInfo.isDelayed && (
                      <div className="mt-2 p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <AlertTriangle size={14} />
                          {delayInfo.label}
                        </span>
                        <button
                          onClick={() => openDelayLogModal(req)}
                          className="text-[10px] underline font-bold"
                        >
                          {isAr ? 'تسجيل سبب' : 'Log'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => { setSelectedRequest(req); setShowDetailsModal(true); }}
                    className="px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1"
                  >
                    <Eye size={14} />
                    {isAr ? 'التفاصيل' : 'Details'}
                  </button>

                  {/* Stage-specific quick action */}
                  {req.status === 'Pending Quality' && (isQualityUser || isAdmin) && (
                    <button
                      onClick={() => openQualityModal(req)}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                    >
                      <ShieldCheck size={14} />
                      {isAr ? 'اعتماد المواصفات' : 'Specs'}
                    </button>
                  )}

                  {req.status === 'Pending Procurement' && (isProcurementUser || isAdmin) && (
                    <button
                      onClick={() => openProcurementModal(req)}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                    >
                      <Truck size={14} />
                      {isAr ? 'تأكيد التوريد' : 'Confirm'}
                    </button>
                  )}

                  {['In Progress', 'Procurement Confirmed'].includes(req.status) && (isProcurementUser || isAdmin) && (
                    <button
                      onClick={() => openArrivalModal(req)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                    >
                      <PackageCheck size={14} />
                      {isAr ? 'تأكيد الوصول' : 'Arrived'}
                    </button>
                  )}

                  {req.status === 'Returned to Sales' && (isSalesUser || isAdmin) && (
                    <button
                      onClick={() => openEditSalesModal(req)}
                      className="px-3 py-1.5 rounded-xl bg-orange-600 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
                    >
                      <Edit3 size={14} />
                      {isAr ? 'تعديل الطلب' : 'Edit'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ANALYTICS & CYCLE TIMES VIEW */
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Cycle Time Overview */}
            <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center font-bold">
                  <Timer size={22} />
                </div>
                <div>
                  <h3 className="font-bold text-zinc-900 dark:text-white text-base">
                    {isAr ? 'متوسط زمن دورة العينة' : 'Average Cycle Time'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {isAr ? 'من تاريخ إنشاء الطلب حتى الوصول الفعلي' : 'From sales request to actual arrival'}
                  </p>
                </div>
              </div>

              <div className="text-4xl font-black text-emerald-600 dark:text-emerald-400">
                {stats.avgCycleDays} <span className="text-sm font-normal text-zinc-400">{isAr ? 'يوم' : 'days'}</span>
              </div>

              <div className="text-xs text-zinc-500 pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-1">
                <div className="flex justify-between">
                  <span>{isAr ? 'المستهدف الإجمالي:' : 'Total Target:'}</span>
                  <strong className="text-zinc-800 dark:text-zinc-200">{targets.totalCycleDays} {isAr ? 'يوم' : 'days'}</strong>
                </div>
                <div className="flex justify-between">
                  <span>{isAr ? 'نسبة الالتزام بالموعد:' : 'On-Time Rate:'}</span>
                  <strong className="text-emerald-600 font-bold">{stats.onTimeRate}%</strong>
                </div>
              </div>
            </div>

            {/* Department SLAs comparison */}
            <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center font-bold">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="font-bold text-zinc-900 dark:text-white text-base">
                    {isAr ? 'مستهدفات الإدارات (SLA)' : 'Department SLAs'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {isAr ? 'الحد الأقصى للوقت المخصص لكل إدارة' : 'Target processing times per department'}
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">{isAr ? 'الجودة (تحديد المواصفات):' : 'Quality (Specs SLA):'}</span>
                  <span className="font-mono font-bold text-amber-600">{targets.qualityReviewHours} {isAr ? 'ساعة' : 'hrs'}</span>
                </div>
                <div className="flex justify-between items-center p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">{isAr ? 'المشتريات (تأكيد الطلب):' : 'Procurement (Confirmation SLA):'}</span>
                  <span className="font-mono font-bold text-blue-600">{targets.procurementConfirmHours} {isAr ? 'ساعة' : 'hrs'}</span>
                </div>
                <div className="flex justify-between items-center p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50">
                  <span className="font-bold text-zinc-700 dark:text-zinc-300">{isAr ? 'المورد (زمن التوريد):' : 'Supplier Lead Time:'}</span>
                  <span className="font-mono font-bold text-emerald-600">{targets.supplierLeadDays} {isAr ? 'أيام' : 'days'}</span>
                </div>
              </div>
            </div>

            {/* Delay Causes Summary */}
            <div className="bg-white dark:bg-zinc-900 rounded-3xl p-6 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center font-bold">
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h3 className="font-bold text-zinc-900 dark:text-white text-base">
                    {isAr ? 'المسؤول عن التأخير' : 'Delay Accountability'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {isAr ? 'توزيع أسباب التأخير المسجلة' : 'Recorded root causes'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                {(() => {
                  const delayLogsAll = requests.flatMap(r => r.delayLogs || []);
                  if (delayLogsAll.length === 0) {
                    return <div className="text-zinc-400 py-3 text-center">{isAr ? 'لا توجد تأخيرات مسجلة' : 'No delay records'}</div>;
                  }
                  const counts: Record<string, number> = {};
                  delayLogsAll.forEach(d => {
                    counts[d.responsiblePartyAr] = (counts[d.responsiblePartyAr] || 0) + 1;
                  });
                  return Object.entries(counts).map(([party, count]) => (
                    <div key={party} className="flex justify-between items-center py-1 border-b border-zinc-100 dark:border-zinc-800">
                      <span className="font-semibold">{party}</span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 font-bold">{count} {isAr ? 'حالة' : 'cases'}</span>
                    </div>
                  ));
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 1: Create New Sample Request (Sales)                */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-2xl w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-y-auto max-h-[90vh]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
                    <FlaskConical size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                      {isAr ? 'طلب عينة جديد (إدارة المبيعات)' : 'New Sample Request (Sales)'}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {isAr ? 'سيتم توليد رقم الطلب تلقائياً وتحويله لإدارة الجودة' : 'Auto-generated request number forwarded to Quality'}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowCreateModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleCreateRequest} className="space-y-4 mt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Customer Name */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'اسم العميل *' : 'Customer Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={salesForm.customerName}
                      onChange={(e) => setSalesForm({ ...salesForm, customerName: e.target.value })}
                      placeholder={isAr ? 'مثال: شركة الأهرام للصناعات الغذائية' : 'Customer name'}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Product Name */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'اسم المنتج المطلوب *' : 'Product Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={salesForm.productName}
                      onChange={(e) => setSalesForm({ ...salesForm, productName: e.target.value })}
                      placeholder={isAr ? 'مثال: زيتون كالاماتا سوبر جامبو' : 'Product name'}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Requested Quantity */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'الكمية المطلوبة *' : 'Requested Quantity *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={salesForm.requestedQuantity}
                      onChange={(e) => setSalesForm({ ...salesForm, requestedQuantity: e.target.value })}
                      placeholder={isAr ? 'مثال: 5 كجم / 2 برطمان' : 'e.g. 5 kg'}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Required Delivery Date */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'التاريخ المطلوب لوصول العينة *' : 'Required Delivery Date *'}
                    </label>
                    <input
                      type="date"
                      required
                      value={salesForm.requiredDeliveryDate}
                      onChange={(e) => setSalesForm({ ...salesForm, requiredDeliveryDate: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Reason for Request */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'الغرض من طلب العينة' : 'Reason for Request'}
                  </label>
                  <input
                    type="text"
                    value={salesForm.reasonForRequest}
                    onChange={(e) => setSalesForm({ ...salesForm, reasonForRequest: e.target.value })}
                    placeholder={isAr ? 'مثال: عرض تجاري لعميل تصدير جديد / اختبار معملي' : 'Reason / purpose'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Sales Responsible */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'مسؤول المبيعات' : 'Sales Responsible'}
                  </label>
                  <input
                    type="text"
                    value={salesForm.salesResponsibleName}
                    onChange={(e) => setSalesForm({ ...salesForm, salesResponsibleName: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'ملاحظات إضافية' : 'Additional Notes'}
                  </label>
                  <textarea
                    rows={3}
                    value={salesForm.salesNotes}
                    onChange={(e) => setSalesForm({ ...salesForm, salesNotes: e.target.value })}
                    placeholder={isAr ? 'أي مواصفات خاصة أو تعليمات للعميل...' : 'Notes...'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 flex items-center gap-2"
                  >
                    <Send size={16} />
                    {isAr ? 'إرسال الطلب للجودة' : 'Submit to Quality'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* MODAL 2: Edit Returned Request (Sales)                    */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showEditSalesModal && selectedRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-2xl w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-y-auto max-h-[90vh]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-600 flex items-center justify-center">
                    <RotateCcw size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                      {isAr ? `تعديل الطلب المرتجع: ${selectedRequest.requestNumber}` : `Edit Returned Request: ${selectedRequest.requestNumber}`}
                    </h2>
                    <p className="text-xs text-orange-600 font-medium">
                      {isAr ? `سبب الإرجاع من الجودة: ${selectedRequest.returnReason || 'استكمال المواصفات'}` : `Return reason: ${selectedRequest.returnReason}`}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowEditSalesModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleResubmitSales} className="space-y-4 mt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'اسم العميل' : 'Customer Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={salesForm.customerName}
                      onChange={(e) => setSalesForm({ ...salesForm, customerName: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'اسم المنتج' : 'Product Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={salesForm.productName}
                      onChange={(e) => setSalesForm({ ...salesForm, productName: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'الكمية المطلوبة' : 'Requested Quantity'}
                    </label>
                    <input
                      type="text"
                      required
                      value={salesForm.requestedQuantity}
                      onChange={(e) => setSalesForm({ ...salesForm, requestedQuantity: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'الموعد المطلوب لوصول العينة' : 'Required Delivery Date'}
                    </label>
                    <input
                      type="date"
                      required
                      value={salesForm.requiredDeliveryDate}
                      onChange={(e) => setSalesForm({ ...salesForm, requiredDeliveryDate: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'رد وملاحظات المبيعات على استفسار الجودة' : 'Sales Response / Notes'}
                  </label>
                  <textarea
                    rows={3}
                    value={salesForm.salesNotes}
                    onChange={(e) => setSalesForm({ ...salesForm, salesNotes: e.target.value })}
                    placeholder={isAr ? 'توضيح النقاط والتعديلات المطلوبة...' : 'Response notes...'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowEditSalesModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-sm shadow-lg shadow-orange-600/20 flex items-center gap-2"
                  >
                    <Send size={16} />
                    {isAr ? 'إعادة الإرسال للجودة' : 'Resubmit to Quality'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* MODAL 3: Quality Review & Specifications                  */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showQualityModal && selectedRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-2xl w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-y-auto max-h-[90vh]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
                    <ShieldCheck size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                      {isAr ? `مراجعة واعتماد مواصفات الجودة (${selectedRequest.requestNumber})` : `Quality Review (${selectedRequest.requestNumber})`}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {isAr ? `العميل: ${selectedRequest.customerName} | المنتج: ${selectedRequest.productName}` : `${selectedRequest.customerName} - ${selectedRequest.productName}`}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowQualityModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Sales Info Summary Box */}
              <div className="mt-4 p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 text-xs space-y-1.5">
                <div className="font-bold text-zinc-700 dark:text-zinc-300">{isAr ? 'بيانات طلب المبيعات:' : 'Sales Request Summary:'}</div>
                <div className="grid grid-cols-2 gap-2 text-zinc-600 dark:text-zinc-400">
                  <div>{isAr ? 'الكمية المطلوبة من المبيعات:' : 'Sales Qty:'} <strong>{selectedRequest.requestedQuantity}</strong></div>
                  <div>{isAr ? 'الموعد المطلوب للمبيعات:' : 'Needed by:'} <strong>{selectedRequest.requiredDeliveryDate}</strong></div>
                  <div>{isAr ? 'مسؤول المبيعات:' : 'Sales Resp:'} <strong>{selectedRequest.salesResponsibleName}</strong></div>
                  <div>{isAr ? 'الغرض:' : 'Purpose:'} <span>{selectedRequest.reasonForRequest || '-'}</span></div>
                </div>
                {selectedRequest.salesNotes && (
                  <div className="text-zinc-500 italic mt-1">{isAr ? 'ملاحظات المبيعات:' : 'Notes:'} {selectedRequest.salesNotes}</div>
                )}
              </div>

              <form onSubmit={handleQualitySubmit} className="space-y-4 mt-6">
                {/* Decision Radio */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-2">
                    {isAr ? 'قرار إدارة الجودة *' : 'Quality Decision *'}
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setQualityForm({ ...qualityForm, qualityDecision: 'Approved' })}
                      className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-all ${
                        qualityForm.qualityDecision === 'Approved'
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 ring-2 ring-emerald-500/20'
                          : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <CheckCircle2 size={18} />
                      {isAr ? 'اعتماد المواصفات' : 'Approve'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setQualityForm({ ...qualityForm, qualityDecision: 'Modification Requested' })}
                      className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-all ${
                        qualityForm.qualityDecision === 'Modification Requested'
                          ? 'bg-orange-500/15 border-orange-500 text-orange-600 ring-2 ring-orange-500/20'
                          : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <RotateCcw size={18} />
                      {isAr ? 'طلب تعديل (إرجاع للمبيعات)' : 'Return to Sales'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setQualityForm({ ...qualityForm, qualityDecision: 'Rejected' })}
                      className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-all ${
                        qualityForm.qualityDecision === 'Rejected'
                          ? 'bg-rose-500/15 border-rose-500 text-rose-600 ring-2 ring-rose-500/20'
                          : 'bg-zinc-50 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <XCircle size={18} />
                      {isAr ? 'رفض الطلب' : 'Reject'}
                    </button>
                  </div>
                </div>

                {/* If Modification Requested: show return reason */}
                {qualityForm.qualityDecision === 'Modification Requested' && (
                  <div className="p-4 rounded-2xl bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-800 space-y-2">
                    <label className="block text-xs font-bold text-orange-800 dark:text-orange-300">
                      {isAr ? 'سبب الإرجاع والبيانات المطلوب تعديلها من المبيعات *' : 'Reason for Return to Sales *'}
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={qualityForm.returnReason}
                      onChange={(e) => setQualityForm({ ...qualityForm, returnReason: e.target.value })}
                      placeholder={isAr ? 'مثال: يرجى تحديد نوع المحلول والعيار بدقة، أو تحديد حجم البرطمان...' : 'Reason for return...'}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-orange-200 dark:border-orange-700 text-sm focus:outline-none"
                    />
                  </div>
                )}

                {/* If Approved: show specs fields */}
                {qualityForm.qualityDecision === 'Approved' && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Sample Type */}
                      <div>
                        <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          {isAr ? 'نوع العينة' : 'Sample Type'}
                        </label>
                        <select
                          value={qualityForm.sampleType}
                          onChange={(e) => setQualityForm({ ...qualityForm, sampleType: e.target.value })}
                          className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                        >
                          <option value="عينة خام (Raw Material)">عينة خام (Raw Material)</option>
                          <option value="عينة نصف مصنع (Semi-Finished)">عينة نصف مصنع (Semi-Finished)</option>
                          <option value="عينة منتج تام معبأ (Finished Packaging)">عينة منتج تام معبأ (Finished Packaging)</option>
                          <option value="عينة محلول تخليل (Brine / Lab)">عينة محلول تخليل (Brine / Lab)</option>
                          <option value="تعبئة وتغليف (Packaging Material)">تعبئة وتغليف (Packaging Material)</option>
                        </select>
                      </div>

                      {/* Approved Sample Quantity */}
                      <div>
                        <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          {isAr ? 'كمية العينة المعتمدة للجودة' : 'Approved Sample Quantity'}
                        </label>
                        <input
                          type="text"
                          value={qualityForm.approvedSampleQuantity}
                          onChange={(e) => setQualityForm({ ...qualityForm, approvedSampleQuantity: e.target.value })}
                          placeholder={isAr ? 'مثال: 5 كجم' : 'Quantity'}
                          className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                        />
                      </div>
                    </div>

                    {/* Required Specifications */}
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        {isAr ? 'المواصفات الفنية المطلوبة (Caliber, Color, Texture, etc.)' : 'Required Technical Specifications'}
                      </label>
                      <textarea
                        rows={3}
                        value={qualityForm.requiredSpecifications}
                        onChange={(e) => setQualityForm({ ...qualityForm, requiredSpecifications: e.target.value })}
                        placeholder={isAr ? 'مثال: العيار 180-200، نسبة الملح 6-8%، خالٍ من العيوب والديدان والندبات، قوام متماسك ولون طبيعي...' : 'Specifications...'}
                        className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                      />
                    </div>

                    {/* Quality Requirements */}
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        {isAr ? 'اشتراطات الجودة والمعايير القياسية' : 'Quality Requirements'}
                      </label>
                      <input
                        type="text"
                        value={qualityForm.qualityRequirements}
                        onChange={(e) => setQualityForm({ ...qualityForm, qualityRequirements: e.target.value })}
                        placeholder={isAr ? 'مثال: مطابقة المواصفة القياسية المصرية، تقرير تحليلي من المعمل المعتمد...' : 'Requirements'}
                        className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                      />
                    </div>
                  </>
                )}

                {/* Quality Notes */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'ملاحظات مسؤول الجودة' : 'Quality Responsible Notes'}
                  </label>
                  <textarea
                    rows={2}
                    value={qualityForm.qualityNotes}
                    onChange={(e) => setQualityForm({ ...qualityForm, qualityNotes: e.target.value })}
                    placeholder={isAr ? 'أي ملاحظات إضافية...' : 'Notes...'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowQualityModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm shadow-lg shadow-amber-600/20 flex items-center gap-2"
                  >
                    <Check size={16} />
                    {qualityForm.qualityDecision === 'Approved' 
                      ? (isAr ? 'اعتماد وتحويل للمشتريات' : 'Approve & Forward to Procurement')
                      : qualityForm.qualityDecision === 'Modification Requested'
                      ? (isAr ? 'إرجاع للمبيعات' : 'Return to Sales')
                      : (isAr ? 'تأكيد الرفض' : 'Confirm Rejection')}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* MODAL 4: Procurement Confirmation & ETA                   */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showProcurementModal && selectedRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-2xl w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-y-auto max-h-[90vh]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-600 flex items-center justify-center">
                    <Truck size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                      {isAr ? `تأكيد طلب التوريد وتحديد موعد الوصول (${selectedRequest.requestNumber})` : `Procurement Confirmation (${selectedRequest.requestNumber})`}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {isAr ? 'تسجيل المورد، موعد الوصول المتوقع (ETA) وتأكيد المشتريات' : 'Set supplier, ETA, and confirm order'}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowProcurementModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Quality Specs Summary Card */}
              <div className="mt-4 p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700/60 text-xs space-y-1">
                <div className="font-bold text-zinc-700 dark:text-zinc-300">{isAr ? 'مواصفات الجودة المعتمدة:' : 'Approved Specs:'}</div>
                <p className="text-zinc-600 dark:text-zinc-300">{selectedRequest.requiredSpecifications || isAr ? 'لا توجد مواصفات فنية إضافية' : 'Standard'}</p>
                <div className="flex gap-4 text-zinc-500 pt-1">
                  <span>{isAr ? 'الكمية المعتمدة:' : 'Approved Qty:'} <strong>{selectedRequest.approvedSampleQuantity || selectedRequest.requestedQuantity}</strong></span>
                  <span>{isAr ? 'نوع العينة:' : 'Type:'} <strong>{selectedRequest.sampleType || '-'}</strong></span>
                </div>
              </div>

              <form onSubmit={handleProcurementSubmit} className="space-y-4 mt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Supplier Name */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'اسم المورد المكلف بتوريد العينة *' : 'Supplier Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={procurementForm.supplierName}
                      onChange={(e) => setProcurementForm({ ...procurementForm, supplierName: e.target.value })}
                      placeholder={isAr ? 'مثال: شركة وادي النيل للحاصلات' : 'Supplier name'}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>

                  {/* Supplier Confirmation Date */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'تاريخ تأكيد المورد' : 'Supplier Confirmation Date'}
                    </label>
                    <input
                      type="date"
                      value={procurementForm.supplierConfirmationDate}
                      onChange={(e) => setProcurementForm({ ...procurementForm, supplierConfirmationDate: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>

                  {/* Expected Arrival Date (ETA) */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'موعد الوصول المتوقع (ETA) *' : 'Expected Arrival Date (ETA) *'}
                    </label>
                    <input
                      type="date"
                      required
                      value={procurementForm.expectedArrivalDate}
                      onChange={(e) => setProcurementForm({ ...procurementForm, expectedArrivalDate: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>

                  {/* Purchase Order Number */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'رقم أمر الشراء (PO) إن وجد' : 'Purchase Order Number (PO)'}
                    </label>
                    <input
                      type="text"
                      value={procurementForm.purchaseOrderNumber}
                      onChange={(e) => setProcurementForm({ ...procurementForm, purchaseOrderNumber: e.target.value })}
                      placeholder={isAr ? 'مثال: PO-2025-089' : 'PO Number'}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Procurement Notes */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'ملاحظات المشتريات وطريقة الشحن' : 'Procurement Notes & Logistics'}
                  </label>
                  <textarea
                    rows={2}
                    value={procurementForm.procurementNotes}
                    onChange={(e) => setProcurementForm({ ...procurementForm, procurementNotes: e.target.value })}
                    placeholder={isAr ? 'ملاحظات الاتفاق مع المورد وتفاصيل الشحن...' : 'Notes...'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                {/* Confirmation Checkbox */}
                <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="procConfirmation"
                    checked={procurementForm.procurementConfirmation}
                    onChange={(e) => setProcurementForm({ ...procurementForm, procurementConfirmation: e.target.checked })}
                    className="w-5 h-5 rounded text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="procConfirmation" className="text-xs font-bold text-blue-900 dark:text-blue-300 cursor-pointer">
                    {isAr 
                      ? 'أؤكد استلام طلب العينة من الجودة وتأكيد المورد بتوفيرها في الموعد المحدد أعلاه' 
                      : 'I confirm order receipt and supplier commitment for the ETA specified'}
                  </label>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowProcurementModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg shadow-blue-600/20 flex items-center gap-2"
                  >
                    <Check size={16} />
                    {isAr ? 'تأكيد الطلب وتحديد الموعد' : 'Confirm Order & ETA'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* MODAL 5: Arrival Confirmation (Procurement)                */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showArrivalModal && selectedRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-xl w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-y-auto max-h-[90vh]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
                    <PackageCheck size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                      {isAr ? `تأكيد وصول العينة فعلياً (${selectedRequest.requestNumber})` : `Confirm Sample Arrival (${selectedRequest.requestNumber})`}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {isAr ? `المورد: ${selectedRequest.supplierName || '-'} | العميل: ${selectedRequest.customerName}` : `${selectedRequest.supplierName} - ${selectedRequest.customerName}`}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowArrivalModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleArrivalSubmit} className="space-y-4 mt-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Actual Arrival Date */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'تاريخ الوصول الفعلي *' : 'Actual Arrival Date *'}
                    </label>
                    <input
                      type="date"
                      required
                      value={arrivalForm.actualArrivalDate}
                      onChange={(e) => setArrivalForm({ ...arrivalForm, actualArrivalDate: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>

                  {/* Received Quantity */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      {isAr ? 'الكمية التي وصلت فعلياً *' : 'Received Quantity *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={arrivalForm.receivedQuantity}
                      onChange={(e) => setArrivalForm({ ...arrivalForm, receivedQuantity: e.target.value })}
                      placeholder={isAr ? 'مثال: 5 كجم' : 'e.g. 5 kg'}
                      className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Delivery Notes */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'ملاحظات الاستلام وحالة العينة عند الوصول' : 'Delivery & Packaging Notes'}
                  </label>
                  <textarea
                    rows={3}
                    value={arrivalForm.deliveryNotes}
                    onChange={(e) => setArrivalForm({ ...arrivalForm, deliveryNotes: e.target.value })}
                    placeholder={isAr ? 'حالة التغليف، السائق، إذن الاستلام، رقم البوليصة...' : 'Notes...'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="arrivalConfirm"
                    checked={arrivalForm.arrivalConfirmed}
                    onChange={(e) => setArrivalForm({ ...arrivalForm, arrivalConfirmed: e.target.checked })}
                    className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <label htmlFor="arrivalConfirm" className="text-xs font-bold text-emerald-900 dark:text-emerald-300 cursor-pointer">
                    {isAr 
                      ? 'أؤكد استلام العينة فعلياً وإشعار مسؤولي المبيعات والجودة فوراً' 
                      : 'I confirm actual sample arrival and instant notification to Sales and Quality'}
                  </label>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowArrivalModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 flex items-center gap-2"
                  >
                    <PackageCheck size={16} />
                    {isAr ? 'تأكيد وصول العينة (Arrived)' : 'Confirm Arrival (Arrived)'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* MODAL 6: Log Delay Cause & Accountability                 */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showDelayLogModal && selectedRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-xl w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-y-auto max-h-[90vh]"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center">
                    <AlertTriangle size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                      {isAr ? `تسجيل سبب التأخير والمسؤول عنه (${selectedRequest.requestNumber})` : `Log Delay Accountability (${selectedRequest.requestNumber})`}
                    </h2>
                    <p className="text-xs text-rose-500 font-bold">
                      {getDelayInfo(selectedRequest).label}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowDelayLogModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleDelayLogSubmit} className="space-y-4 mt-6">
                {/* Responsible Party Selector */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'الإدارة أو الطرف المتسبب في التأخير *' : 'Responsible Entity for Delay *'}
                  </label>
                  <select
                    value={delayForm.responsibleParty}
                    onChange={(e: any) => setDelayForm({ ...delayForm, responsibleParty: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white font-bold"
                  >
                    <option value="Supplier">{isAr ? 'المورد (Supplier)' : 'Supplier'}</option>
                    <option value="Procurement">{isAr ? 'إدارة المشتريات (Procurement)' : 'Procurement'}</option>
                    <option value="Quality">{isAr ? 'إدارة الجودة (Quality)' : 'Quality'}</option>
                    <option value="Sales">{isAr ? 'إدارة المبيعات (Sales)' : 'Sales'}</option>
                    <option value="Incomplete Info">{isAr ? 'نقص بيانات ومواصفات من البداية' : 'Incomplete Specs'}</option>
                    <option value="Logistics">{isAr ? 'شحن ونقل وتخليص' : 'Logistics'}</option>
                    <option value="Other">{isAr ? 'أسباب أخرى' : 'Other'}</option>
                  </select>
                </div>

                {/* Reason description */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'شرح سبب التأخير (Root Cause) *' : 'Root Cause Description *'}
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={delayForm.reason}
                    onChange={(e) => setDelayForm({ ...delayForm, reason: e.target.value })}
                    placeholder={isAr ? 'توضيح سبب التأخر الفعلي بدقة...' : 'Explain the reason...'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                {/* Corrective Action */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'الإجراء التصحيحي المتخذ' : 'Corrective Action Taken'}
                  </label>
                  <input
                    type="text"
                    value={delayForm.correctiveAction}
                    onChange={(e) => setDelayForm({ ...delayForm, correctiveAction: e.target.value })}
                    placeholder={isAr ? 'مثال: تم التواصل مع مورد بديل / تم التعجيل من قبل مدير المشتريات' : 'Corrective action'}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowDelayLogModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm shadow-lg shadow-rose-600/20 flex items-center gap-2"
                  >
                    <Check size={16} />
                    {isAr ? 'حفظ وتوثيق التأخير' : 'Save Delay Log'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* MODAL 7: Request Details & Interactive Timeline           */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showDetailsModal && selectedRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-4xl w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-y-auto max-h-[92vh] space-y-6"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center font-bold">
                    <FlaskConical size={26} />
                  </div>
                  <div>
                    <div className="flex items-center gap-3">
                      <h2 className="text-xl md:text-2xl font-black text-zinc-900 dark:text-white font-mono">
                        {selectedRequest.requestNumber}
                      </h2>
                      {getStatusBadge(selectedRequest.status)}
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {isAr ? `تاريخ الإنشاء: ${selectedRequest.requestDate?.split('T')[0]} | العميل: ${selectedRequest.customerName}` : `Created: ${selectedRequest.requestDate?.split('T')[0]} | ${selectedRequest.customerName}`}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowDetailsModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Visual Workflow Stage Stepper */}
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-800">
                <div className="text-xs font-bold text-zinc-400 mb-3 uppercase tracking-wider">
                  {isAr ? 'مراحل دورة طلب العينة:' : 'Workflow Stages:'}
                </div>
                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  {/* Stage 1: Sales */}
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-500/30">
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <CheckCircle2 size={14} className="text-emerald-600" />
                      <span>{isAr ? 'المبيعات' : 'Sales'}</span>
                    </div>
                    <div className="text-[10px] text-zinc-500 font-normal">{selectedRequest.requestDate?.split('T')[0]}</div>
                  </div>

                  {/* Stage 2: Quality */}
                  <div className={`p-2.5 rounded-xl font-bold border ${
                    selectedRequest.qualityDecision === 'Approved'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : selectedRequest.status === 'Pending Quality'
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 animate-pulse'
                      : selectedRequest.status === 'Returned to Sales'
                      ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 border-transparent'
                  }`}>
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <ShieldCheck size={14} />
                      <span>{isAr ? 'الجودة' : 'Quality'}</span>
                    </div>
                    <div className="text-[10px] text-zinc-500 font-normal">
                      {selectedRequest.qualityDecision ? selectedRequest.qualityDecision : (isAr ? 'بانتظار المراجعة' : 'Pending')}
                    </div>
                  </div>

                  {/* Stage 3: Procurement Confirm */}
                  <div className={`p-2.5 rounded-xl font-bold border ${
                    selectedRequest.procurementConfirmation
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : selectedRequest.status === 'Pending Procurement'
                      ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30 animate-pulse'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 border-transparent'
                  }`}>
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <Truck size={14} />
                      <span>{isAr ? 'المشتريات' : 'Procurement'}</span>
                    </div>
                    <div className="text-[10px] text-zinc-500 font-normal">
                      {selectedRequest.expectedArrivalDate ? `ETA: ${selectedRequest.expectedArrivalDate}` : (isAr ? 'تأكيد التوريد' : 'Confirm')}
                    </div>
                  </div>

                  {/* Stage 4: Arrived */}
                  <div className={`p-2.5 rounded-xl font-bold border ${
                    selectedRequest.status === 'Arrived'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : ['In Progress', 'Procurement Confirmed'].includes(selectedRequest.status)
                      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-400 border-transparent'
                  }`}>
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <PackageCheck size={14} />
                      <span>{isAr ? 'الوصول الفعلي' : 'Arrived'}</span>
                    </div>
                    <div className="text-[10px] text-zinc-500 font-normal">
                      {selectedRequest.actualArrivalDate || (isAr ? 'قيد التوريد' : 'In transit')}
                    </div>
                  </div>
                </div>
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Sales Section */}
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-800 space-y-2 text-xs">
                  <div className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 text-sm pb-1 border-b border-zinc-200 dark:border-zinc-700">
                    <User size={16} className="text-emerald-600" />
                    {isAr ? 'بيانات المبيعات (Sales)' : 'Sales Details'}
                  </div>
                  <div>{isAr ? 'العميل:' : 'Customer:'} <strong className="text-zinc-900 dark:text-white">{selectedRequest.customerName}</strong></div>
                  <div>{isAr ? 'المنتج:' : 'Product:'} <strong className="text-zinc-900 dark:text-white">{selectedRequest.productName}</strong></div>
                  <div>{isAr ? 'الكمية المطلوبة:' : 'Requested Qty:'} <strong className="text-zinc-900 dark:text-white">{selectedRequest.requestedQuantity}</strong></div>
                  <div>{isAr ? 'الموعد المطلوب:' : 'Needed By:'} <strong>{selectedRequest.requiredDeliveryDate}</strong></div>
                  <div>{isAr ? 'مسؤول المبيعات:' : 'Sales Resp:'} <span>{selectedRequest.salesResponsibleName}</span></div>
                  {selectedRequest.salesNotes && (
                    <div>{isAr ? 'ملاحظات المبيعات:' : 'Notes:'} <span className="italic text-zinc-500">{selectedRequest.salesNotes}</span></div>
                  )}
                </div>

                {/* Quality Section */}
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-800 space-y-2 text-xs">
                  <div className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 text-sm pb-1 border-b border-zinc-200 dark:border-zinc-700">
                    <ShieldCheck size={16} className="text-amber-600" />
                    {isAr ? 'مواصفات الجودة (Quality)' : 'Quality Specs'}
                  </div>
                  <div>{isAr ? 'نوع العينة:' : 'Type:'} <strong>{selectedRequest.sampleType || '-'}</strong></div>
                  <div>{isAr ? 'الكمية المعتمدة:' : 'Approved Qty:'} <strong>{selectedRequest.approvedSampleQuantity || selectedRequest.requestedQuantity}</strong></div>
                  <div>{isAr ? 'المواصفات المطلوبة:' : 'Specs:'} <span className="text-zinc-700 dark:text-zinc-300">{selectedRequest.requiredSpecifications || (isAr ? 'قياسية' : 'Standard')}</span></div>
                  {selectedRequest.qualityRequirements && (
                    <div>{isAr ? 'اشتراطات الجودة:' : 'Requirements:'} <span>{selectedRequest.qualityRequirements}</span></div>
                  )}
                  <div>{isAr ? 'مسؤول الجودة:' : 'Quality Resp:'} <span>{selectedRequest.qualityResponsibleName || '-'}</span></div>
                </div>

                {/* Procurement Section */}
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-800 space-y-2 text-xs">
                  <div className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 text-sm pb-1 border-b border-zinc-200 dark:border-zinc-700">
                    <Truck size={16} className="text-blue-600" />
                    {isAr ? 'بيانات المشتريات (Procurement)' : 'Procurement & Supplier'}
                  </div>
                  <div>{isAr ? 'المورد:' : 'Supplier:'} <strong className="text-zinc-900 dark:text-white">{selectedRequest.supplierName || (isAr ? 'لم يحدد' : 'Not assigned')}</strong></div>
                  <div>{isAr ? 'موعد الوصول المتوقع (ETA):' : 'ETA:'} <strong>{selectedRequest.expectedArrivalDate || '-'}</strong></div>
                  <div>{isAr ? 'رقم أمر الشراء (PO):' : 'PO Number:'} <strong>{selectedRequest.purchaseOrderNumber || '-'}</strong></div>
                  <div>{isAr ? 'مسؤول المشتريات:' : 'Procurement Resp:'} <span>{selectedRequest.procurementResponsibleName || '-'}</span></div>
                  {selectedRequest.procurementNotes && (
                    <div>{isAr ? 'ملاحظات المشتريات:' : 'Notes:'} <span className="italic text-zinc-500">{selectedRequest.procurementNotes}</span></div>
                  )}
                </div>

                {/* Actual Arrival Section */}
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-800 space-y-2 text-xs">
                  <div className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 text-sm pb-1 border-b border-zinc-200 dark:border-zinc-700">
                    <PackageCheck size={16} className="text-emerald-600" />
                    {isAr ? 'الوصول الفعلي (Actual Arrival)' : 'Actual Arrival'}
                  </div>
                  <div>{isAr ? 'تاريخ الوصول الفعلي:' : 'Actual Arrival Date:'} <strong className="text-emerald-600 dark:text-emerald-400">{selectedRequest.actualArrivalDate || (isAr ? 'لم تصل بعد' : 'Not arrived')}</strong></div>
                  <div>{isAr ? 'الكمية المستلمة فعلياً:' : 'Received Qty:'} <strong>{selectedRequest.receivedQuantity || '-'}</strong></div>
                  <div>{isAr ? 'تأكيد الاستلام بواسطة:' : 'Confirmed By:'} <span>{selectedRequest.arrivalConfirmedByName || '-'}</span></div>
                  {selectedRequest.deliveryNotes && (
                    <div>{isAr ? 'ملاحظات الاستلام:' : 'Delivery Notes:'} <span className="italic text-zinc-500">{selectedRequest.deliveryNotes}</span></div>
                  )}
                </div>
              </div>

              {/* Delay Causes Section if any */}
              {selectedRequest.delayLogs && selectedRequest.delayLogs.length > 0 && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 space-y-2 text-xs">
                  <div className="font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5 text-sm">
                    <AlertTriangle size={16} />
                    {isAr ? 'سجل أسباب التأخير والمسؤوليات (Delay Log)' : 'Delay Log & Accountability'}
                  </div>
                  <div className="divide-y divide-rose-200 dark:divide-rose-900/40">
                    {selectedRequest.delayLogs.map(log => (
                      <div key={log.id} className="py-2 text-zinc-700 dark:text-zinc-300">
                        <div className="flex justify-between font-bold">
                          <span>{isAr ? 'المسؤول عن التأخير:' : 'Party:'} <strong className="text-rose-600">{log.responsiblePartyAr}</strong></span>
                          <span className="text-zinc-400 font-mono text-[10px]">{log.loggedAt?.split('T')[0]}</span>
                        </div>
                        <div className="mt-0.5">{log.reason}</div>
                        {log.correctiveAction && (
                          <div className="text-[11px] text-zinc-500 mt-0.5">{isAr ? 'الإجراء المتخذ:' : 'Action:'} {log.correctiveAction}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Chronological Timeline (Audit Trail) */}
              <div className="space-y-3">
                <h3 className="text-sm font-black text-zinc-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Clock size={16} className="text-emerald-600" />
                  {isAr ? 'الخط الزمني وسجل العمليات (Audit Trail):' : 'Audit Trail & Timeline:'}
                </h3>
                <div className="border-r-2 border-emerald-500/40 pr-4 space-y-4">
                  {(selectedRequest.timeline || []).map((event, idx) => (
                    <div key={event.id || idx} className="relative text-xs">
                      <div className="absolute -right-[23px] top-1 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-zinc-900" />
                      <div className="flex items-center justify-between font-bold text-zinc-900 dark:text-white">
                        <span>{event.action}</span>
                        <span className="text-[11px] font-mono text-zinc-400 font-normal">
                          {event.timestamp ? new Date(event.timestamp).toLocaleString(isAr ? 'ar-EG' : 'en-US') : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-2">
                        <span>{isAr ? 'القائم بالإجراء:' : 'By:'} <strong>{event.userName}</strong> ({event.department})</span>
                      </div>
                      {event.notes && (
                        <div className="mt-1 p-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-[11px]">
                          {event.notes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowDetailsModal(false)}
                  className="px-6 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* MODAL 8: Performance Targets Settings (Admin)             */}
      {/* ========================================================= */}
      <AnimatePresence>
        {showTargetsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl max-w-lg w-full p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-600 flex items-center justify-center">
                    <Sliders size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                      {isAr ? 'تعديل المستهدفات الزمنية لكل مرحلة' : 'Configure Performance Targets'}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {isAr ? 'تحديد الحد الأقصى لكل إدارة لحساب مؤشرات الأداء والتأخير' : 'Set SLAs for automated delay calculations'}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setShowTargetsModal(false)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveTargets} className="space-y-4 mt-6">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'مستهدف مراجعة واعتماد الجودة (ساعات)' : 'Quality Review Target (Hours)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={targets.qualityReviewHours}
                    onChange={(e) => setTargets({ ...targets, qualityReviewHours: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'مستهدف تأكيد المشتريات وأمر التوريد (ساعات)' : 'Procurement Confirmation Target (Hours)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={targets.procurementConfirmHours}
                    onChange={(e) => setTargets({ ...targets, procurementConfirmHours: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isAr ? 'المستهدف الإجمالي لدورة العينة بالكامل (أيام)' : 'Overall Total Cycle Target (Days)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={targets.totalCycleDays}
                    onChange={(e) => setTargets({ ...targets, totalCycleDays: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setShowTargetsModal(false)}
                    className="px-5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-sm"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 flex items-center gap-2"
                  >
                    <Check size={16} />
                    {isAr ? 'حفظ المستهدفات' : 'Save Targets'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
