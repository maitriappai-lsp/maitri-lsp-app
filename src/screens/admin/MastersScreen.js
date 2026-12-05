// SCREEN 1 (Admin): Masters -- tabbed Resources / Beneficiaries / Categories / Geo.
// Full Add/Edit/Delete on each, plus an "Import from Excel" stub (real
// version parses an .xlsx with exceljs/SheetJS server-side and upserts by
// code, per Section 6 -- picking a file here just simulates that).
//
// Layout: each tab shows its list of records first, with a round "+" button
// at the top right. Tapping "+" opens the Add form in a bottom-sheet popup.
// Row actions (edit / reset password / deactivate / delete) are compact icons.
import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  Text,
  View,
  Alert,
  TouchableOpacity,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import { ROLE_OPTIONS, isFullAdmin } from '../../utils/roles';
import { useAuth } from '../../context/AuthContext';
import { newestFirstById } from '../../utils/sort';
import { useData } from '../../data/store';
import { apiPost } from '../../data/api';
import { todayLocalYMD } from '../../utils/date';
import { Screen, Card, Chip, Field, Select, PrimaryButton, SecondaryButton, SectionLabel, DateField } from '../../components/UI';
import { colors, spacing } from '../../theme';

const TABS = [
  { key: 'Resources', label: 'Resources', icon: 'briefcase-outline' },
  { key: 'Geo', label: 'Geo', icon: 'location-outline' },
  { key: 'Beneficiaries', label: 'Beneficiaries', icon: 'people-outline' },
  { key: 'Life Skills', label: 'Life Skills', icon: 'school-outline' },
  { key: 'System Parameters', label: 'Settings', icon: 'settings-outline' },
];

export default function MastersScreen() {
  const { currentUser } = useAuth();
  const [tab, setTab] = useState('Resources');
  // Programme Admin has no Settings tab.
  const visibleTabs = isFullAdmin(currentUser?.role) ? TABS : TABS.filter((t) => t.key !== 'System Parameters');

 return (
    <Screen>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: spacing.sm }}>
        Masters
      </Text>

      {/* Two-row tab navigation */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          marginBottom: spacing.md,
        }}
      >
        {visibleTabs.map((item) => {
          const active = tab === item.key;

          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setTab(item.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={{
                width: '31%',
                minHeight: 58,
                marginBottom: spacing.sm,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: active ? colors.primary : colors.border,
                backgroundColor: active ? colors.primary : colors.bg,
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: spacing.sm,
                paddingHorizontal: spacing.xs,
              }}
            >
              <Ionicons
                name={item.icon}
                size={19}
                color={active ? '#fff' : colors.textMuted}
              />
              <Text
                numberOfLines={1}
                style={{
                  marginTop: 4,
                  fontSize: 11,
                  fontWeight: '700',
                  color: active ? '#fff' : colors.text,
                }}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {tab === 'Resources' && <ResourcesTab />}
      {tab === 'Geo' && <GeoTab />}
      {tab === 'Beneficiaries' && <BeneficiariesTab />}
      {tab === 'Life Skills' && <CategoriesTab />}
      {tab === 'System Parameters' && isFullAdmin(currentUser?.role) && <SystemParametersTab />}
    </Screen>
  );
}

// Round "+" button shown at the top-right of each master's list.
function AddButton({ onPress, label }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 3,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <Text style={{ color: '#fff', fontSize: 28, lineHeight: 30, fontWeight: '600' }}>+</Text>
    </TouchableOpacity>
  );
}

// Small tappable icon used in each record row (edit / deactivate / delete).
function IconButton({ name, color, label, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      style={{ padding: 6 }}
    >
      <Ionicons name={name} size={22} color={color} />
    </TouchableOpacity>
  );
}

// Row above each list: "Resources (5)" on the left, "+" on the right.
function ListHeader({ title, count, onAdd, addLabel, readOnly }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: spacing.md,
      }}
    >
      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
        {title} ({count})
      </Text>
      {!readOnly && <AddButton onPress={onAdd} label={addLabel} />}
    </View>
  );
}

// Bottom-sheet popup that holds an "Add ..." form.
function AddModal({ visible, title, onClose, children }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        enabled={Platform.OS === 'ios'}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
          <View
            style={{
              backgroundColor: colors.bg,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              padding: spacing.lg,
              maxHeight: '90%',
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: spacing.md,
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{title}</Text>
              <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={{ color: colors.textMuted, fontSize: 15, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {children}
              <View style={{ height: spacing.xl }} />
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ImportFromExcel({ label, table, columnsHint }) {
  const { refresh } = useData();
  const [importing, setImporting] = useState(false);

  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({
      type: [
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ],
    });
    if (result.canceled) return;
    const file = result.assets?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' });
      const outcome = await apiPost(`/api/import/${table}`, formData);
      await refresh();
      const errorPreview = outcome.errors?.length
        ? `\n\nFirst issue: ${outcome.errors[0]}${outcome.errors.length > 1 ? ` (+${outcome.errors.length - 1} more)` : ''}`
        : '';
      Alert.alert(
        'Import complete',
        `${outcome.inserted} added, ${outcome.updated} updated, ${outcome.skipped} skipped.${errorPreview}`
      );
    } catch (e) {
      Alert.alert('Import failed', e.message || 'Please try again.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card>
      <SectionLabel>Import {label} from Excel</SectionLabel>
      <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
        Upload an .xlsx, one row per record. Column headers (row 1): {columnsHint}. Matching rows are updated,
        new ones are added.
      </Text>
      <SecondaryButton title={importing ? 'Importing...' : 'Choose file & import'} onPress={pick} disabled={importing} />
    </Card>
  );
}

function ResourcesTab() {
  const { db, addRecord, updateRecord, deleteRecord, resetPassword, nextId } = useData();
  const { currentUser } = useAuth();
  const readOnly = !isFullAdmin(currentUser?.role); // Programme Admin: view only
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState('Volunteer');
  const [role, setRole] = useState('Facilitator');
  const [contractStart, setContractStart] = useState('');
  const [contractEnd, setContractEnd] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editType, setEditType] = useState('Volunteer');
  const [editRole, setEditRole] = useState('Facilitator');
  const [editContractStart, setEditContractStart] = useState('');
  const [editContractEnd, setEditContractEnd] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const datePattern = /^\d{4}-\d{2}-\d{2}$/;

  async function addResource() {
    if (!name || !phone) return Alert.alert('Missing fields', 'Name and phone are required.');
    if (contractStart && !datePattern.test(contractStart)) {
      return Alert.alert('Invalid date', 'Contract start should be in YYYY-MM-DD format, e.g. 2026-06-01.');
    }
    if (contractEnd && !datePattern.test(contractEnd)) {
      return Alert.alert('Invalid date', 'Contract end should be in YYYY-MM-DD format, e.g. 2027-05-31.');
    }
    setSaving(true);
    try {
      await addRecord('resources', {
        id: nextId('R', 'resources'),
        name,
        phone,
        email: '',
        address: '',
        type,
        role,
        bloodGroup: '',
        emergencyContact: '',
        contractStart: contractStart || todayLocalYMD(),
        contractEnd,
        facialDataCaptured: false,
        password: 'changeme123',
        mustChangePassword: true,
      });
      Alert.alert(
        'Saved',
        `${name} added. Default password is changeme123 (they'll be asked to change it on first login).`,
        [{ text: 'OK', onPress: () => setShowAdd(false) }]
      );
      setName('');
      setPhone('');
      setContractStart('');
      setContractEnd('');
    } catch (e) {
      Alert.alert('Could not add', e.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(r) {
    setEditingId(r.id);
    setEditName(r.name || '');
    setEditPhone(r.phone || '');
    setEditType(r.type || 'Volunteer');
    setEditRole(r.role || 'Facilitator');
    setEditContractStart(r.contractStart || '');
    setEditContractEnd(r.contractEnd || '');
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit() {
    if (!editName || !editPhone) return Alert.alert('Missing fields', 'Name and phone are required.');
    if (editContractStart && !datePattern.test(editContractStart)) {
      return Alert.alert('Invalid date', 'Contract start should be in YYYY-MM-DD format, e.g. 2026-06-01.');
    }
    if (editContractEnd && !datePattern.test(editContractEnd)) {
      return Alert.alert('Invalid date', 'Contract end should be in YYYY-MM-DD format, e.g. 2027-05-31.');
    }
    setSavingEdit(true);
    try {
      await updateRecord('resources', editingId, {
        name: editName,
        phone: editPhone,
        type: editType,
        role: editRole,
        contractStart: editContractStart,
        contractEnd: editContractEnd,
      });
      Alert.alert('Saved', 'Resource updated.');
      setEditingId(null);
    } catch (e) {
      Alert.alert('Could not save', e.message || 'Please try again.');
    } finally {
      setSavingEdit(false);
    }
  }

  function confirmResetPassword(r) {
    Alert.alert(
      'Reset password',
      `Reset ${r.name}'s password to changeme123? They'll be asked to choose a new one at next login.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              await resetPassword(r.id);
              Alert.alert('Password reset', `${r.name}'s password is now changeme123.`);
            } catch (e) {
              Alert.alert('Could not reset', e.message || 'Please try again.');
            }
          },
        },
      ]
    );
  }

  async function toggleActive(r) {
    const nextActive = !(r.active !== false); // treat missing/undefined as active
    Alert.alert(
      nextActive ? 'Reactivate resource' : 'Deactivate resource',
      nextActive
        ? `${r.name} will be able to log in again.`
        : `${r.name} won't be able to log in until reactivated. Their past records stay intact.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: nextActive ? 'Reactivate' : 'Deactivate',
          style: nextActive ? 'default' : 'destructive',
          onPress: async () => {
            try {
              await updateRecord('resources', r.id, { active: nextActive });
            } catch (e) {
              Alert.alert('Could not update', e.message || 'Please try again.');
            }
          },
        },
      ]
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <ListHeader
        readOnly={readOnly}
        title="Resources"
        count={db.resources.length}
        onAdd={() => setShowAdd(true)}
        addLabel="Add resource"
      />

      <AddModal visible={showAdd} title="Add resource" onClose={() => setShowAdd(false)}>
        <Field label="Name" value={name} onChangeText={setName} placeholder="Full name" />
        <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98400 XXXXX" />
        <SectionLabel>Resource type</SectionLabel>
        <Select
          value={type}
          onSelect={setType}
          options={['Volunteer', 'Honorary Staff', 'Staff'].map((v) => ({ value: v, label: v }))}
        />
        <SectionLabel>Role</SectionLabel>
        <Select
          value={role}
          onSelect={setRole}
          options={ROLE_OPTIONS.map((v) => ({ value: v, label: v }))}
        />
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <DateField label="Contract start" value={contractStart} onChange={setContractStart} placeholder="Default: today" />
          </View>
          <View style={{ flex: 1 }}>
            <DateField label="Contract end (optional)" value={contractEnd} onChange={setContractEnd} />
          </View>
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
          Facial data is captured on-device at onboarding. Aadhar is verified
          manually and never stored.
        </Text>
        <PrimaryButton title={saving ? 'Saving...' : 'Add resource'} onPress={addResource} disabled={saving} />
      </AddModal>

      {[...db.resources].sort(newestFirstById).map((r) => {
        const isActive = r.active !== false;
        return editingId === r.id ? (
          <Card key={r.id}>
            <SectionLabel>Edit resource</SectionLabel>
            <Field label="Name" value={editName} onChangeText={setEditName} placeholder="Full name" />
            <Field label="Phone" value={editPhone} onChangeText={setEditPhone} keyboardType="phone-pad" />
            <SectionLabel>Resource type</SectionLabel>
            <Select
              value={editType}
              onSelect={setEditType}
              options={['Volunteer', 'Honorary Staff', 'Staff'].map((v) => ({ value: v, label: v }))}
            />
            <SectionLabel>Role</SectionLabel>
            <Select
              value={editRole}
              onSelect={setEditRole}
              options={ROLE_OPTIONS.map((v) => ({ value: v, label: v }))}
            />
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <DateField label="Contract start" value={editContractStart} onChange={setEditContractStart} />
              </View>
              <View style={{ flex: 1 }}>
                <DateField label="Contract end (optional)" value={editContractEnd} onChange={setEditContractEnd} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title={savingEdit ? 'Saving...' : 'Save'} onPress={saveEdit} disabled={savingEdit} />
              </View>
              <View style={{ flex: 1 }}>
                <SecondaryButton title="Cancel" onPress={cancelEdit} />
              </View>
            </View>
          </Card>
        ) : (
          <Card key={r.id} style={!isActive ? { opacity: 0.6 } : undefined}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, marginRight: spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>{r.name}</Text>
                  {!isActive && (
                    <Text style={{ color: colors.red, fontWeight: '700', fontSize: 11 }}>INACTIVE</Text>
                  )}
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {r.id} - {r.type} - {r.role}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Contract: {r.contractStart || '—'} to {r.contractEnd || 'open-ended'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', display: readOnly ? 'none' : 'flex' }}>
                <IconButton name="create-outline" color={colors.primary} label="Edit" onPress={() => startEdit(r)} />
                <IconButton
                  name="key-outline"
                  color={colors.textMuted}
                  label="Reset password"
                  onPress={() => confirmResetPassword(r)}
                />
                <IconButton
                  name={isActive ? 'pause-circle-outline' : 'play-circle-outline'}
                  color={isActive ? colors.amber : colors.green}
                  label={isActive ? 'Deactivate' : 'Reactivate'}
                  onPress={() => toggleActive(r)}
                />
                <IconButton
                  name="trash-outline"
                  color={colors.red}
                  label="Delete"
                  onPress={() =>
                    Alert.alert('Delete resource', `Remove ${r.name}?`, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => deleteRecord('resources', r.id).catch((e) => Alert.alert('Cannot delete', e.message || 'Please try again.')) },
                    ])
                  }
                />
              </View>
            </View>
          </Card>
        );
      })}

      {!readOnly && (
      <ImportFromExcel
        label="resources"
        table="resources"
        columnsHint="Name, Phone, Email, Address, Type, Role, Blood Group, Emergency Contact, Contract Start, Contract End"
      />
      )}
    </ScrollView>
  );
}

function BeneficiariesTab() {
  const { db, addRecord, updateRecord, deleteRecord, nextId, getGeo } = useData();
  const { currentUser } = useAuth();
  const readOnly = !isFullAdmin(currentUser?.role); // Programme Admin: view only
  const geoOptions = db.geo.map((g) => ({ value: g.id, label: `${g.school}${g.label ? ' - ' + g.label : ''}` }));

  const [geoId, setGeoId] = useState(geoOptions[0]?.value || '');
  const [school, setSchool] = useState(db.geo[0]?.school || '');
  const [klass, setKlass] = useState('');
  const [section, setSection] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editGeoId, setEditGeoId] = useState('');
  const [editSchool, setEditSchool] = useState('');
  const [editKlass, setEditKlass] = useState('');
  const [editSection, setEditSection] = useState('');

  const [saving, setSaving] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  // School name -> true when expanded (all schools start collapsed).
  const [openSchools, setOpenSchools] = useState({});

  // Schools A-Z; inside each school, classes in natural order (Class 2 before
  // Class 10), then by section.
  const schoolGroups = useMemo(() => {
    const cmp = (x, y) => String(x || '').localeCompare(String(y || ''), undefined, { sensitivity: 'base', numeric: true });
    const bySchool = new Map();
    for (const b of db.beneficiaries) {
      const name = b.school || 'No school name';
      if (!bySchool.has(name)) bySchool.set(name, []);
      bySchool.get(name).push(b);
    }
    return [...bySchool.entries()]
      .sort(([x], [y]) => cmp(x, y))
      .map(([name, rows]) => ({ name, rows: rows.sort((x, y) => cmp(x.class, y.class) || cmp(x.section, y.section)) }));
  }, [db.beneficiaries]);

  const allSchoolsOpen = schoolGroups.length > 0 && schoolGroups.every((g) => openSchools[g.name]);
  function toggleSchool(name) {
    setOpenSchools((prev) => ({ ...prev, [name]: !prev[name] }));
  }
  function setAllSchools(open) {
    const next = {};
    schoolGroups.forEach((g) => (next[g.name] = open));
    setOpenSchools(next);
  }

  function selectGeo(id) {
    setGeoId(id);
    const g = db.geo.find((x) => x.id === id);
    if (g) setSchool(g.school);
  }

  function selectEditGeo(id) {
    setEditGeoId(id);
    const g = db.geo.find((x) => x.id === id);
    if (g) setEditSchool(g.school);
  }

  async function add() {
    if (!school || !klass) return Alert.alert('Missing fields', 'School and class are required.');
    setSaving(true);
    try {
      await addRecord('beneficiaries', {
        id: nextId('EC', 'beneficiaries'),
        school,
        class: klass,
        section,
        geoId: geoId || '',
      });
      setOpenSchools((prev) => ({ ...prev, [school]: true }));
      Alert.alert('Saved', 'Beneficiary added.', [{ text: 'OK', onPress: () => setShowAdd(false) }]);
      setKlass('');
      setSection('');
    } catch (e) {
      Alert.alert('Could not add', e.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(b) {
    setEditingId(b.id);
    setEditGeoId(b.geoId || '');
    setEditSchool(b.school || '');
    setEditKlass(b.class || '');
    setEditSection(b.section || '');
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit() {
    if (!editSchool || !editKlass) return Alert.alert('Missing fields', 'School and class are required.');
    setSavingEdit(true);
    try {
      await updateRecord('beneficiaries', editingId, {
        school: editSchool,
        class: editKlass,
        section: editSection,
        geoId: editGeoId || '',
      });
      setOpenSchools((prev) => ({ ...prev, [editSchool]: true }));
      Alert.alert('Saved', 'Beneficiary updated.');
      setEditingId(null);
    } catch (e) {
      Alert.alert('Could not save', e.message || 'Please try again.');
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <ListHeader
        readOnly={readOnly}
        title="Beneficiaries"
        count={db.beneficiaries.length}
        onAdd={() => setShowAdd(true)}
        addLabel="Add beneficiary"
      />

      <AddModal visible={showAdd} title="Add beneficiary" onClose={() => setShowAdd(false)}>
        {geoOptions.length === 0 ? (
          <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
            No geofences set up yet -- you can still add this beneficiary, but
            attendance geofence checks won't work for it until you add one on
            the Geo tab and edit this beneficiary to link it.
          </Text>
        ) : (
          <>
            <SectionLabel>Geofence</SectionLabel>
            <Select value={geoId} onSelect={selectGeo} options={geoOptions} />
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
              Picking a geofence fills in the school name below -- edit it if
              you want a more specific name (e.g. a wing or campus name).
            </Text>
          </>
        )}
        <Field label="School" value={school} onChangeText={setSchool} placeholder="School name" />
        <Field label="Class" value={klass} onChangeText={setKlass} placeholder="Class 6" />
        <Field label="Section" value={section} onChangeText={setSection} placeholder="A" />
        <PrimaryButton title={saving ? 'Saving...' : 'Add beneficiary'} onPress={add} disabled={saving} />
      </AddModal>

      {schoolGroups.length > 0 && (
        <View style={{ alignItems: 'flex-end', marginBottom: spacing.sm }}>
          <TouchableOpacity onPress={() => setAllSchools(!allSchoolsOpen)}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
              {allSchoolsOpen ? 'Collapse all' : 'Expand all'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {schoolGroups.map((grp) => {
        const open = Boolean(openSchools[grp.name]);
        return (
          <View key={grp.name}>
            <TouchableOpacity
              onPress={() => toggleSchool(grp.name)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${grp.name}, ${grp.rows.length} classes`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.chipBg,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 10,
                paddingVertical: spacing.md,
                paddingHorizontal: spacing.md,
                marginBottom: spacing.sm,
              }}
            >
              <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.text} />
              <Text style={{ flex: 1, marginLeft: spacing.sm, fontWeight: '800', color: colors.text, fontSize: 15 }} numberOfLines={1}>
                {grp.name}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {grp.rows.length} class{grp.rows.length === 1 ? '' : 'es'}
              </Text>
            </TouchableOpacity>
            {open &&
              grp.rows.map((b) => {
              const g = getGeo(b.geoId);
              return editingId === b.id ? (
                <Card key={b.id}>
                  <SectionLabel>Edit beneficiary</SectionLabel>
                  <SectionLabel>Geofence</SectionLabel>
                  {geoOptions.length > 0 && <Select value={editGeoId} onSelect={selectEditGeo} options={geoOptions} />}
                  <Field label="School" value={editSchool} onChangeText={setEditSchool} />
                  <Field label="Class" value={editKlass} onChangeText={setEditKlass} />
                  <Field label="Section" value={editSection} onChangeText={setEditSection} />
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton title={savingEdit ? 'Saving...' : 'Save'} onPress={saveEdit} disabled={savingEdit} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SecondaryButton title="Cancel" onPress={cancelEdit} />
                    </View>
                  </View>
                </Card>
              ) : (
                <Card key={b.id}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1, marginRight: spacing.sm }}>
                      <Text style={{ fontWeight: '700', color: colors.text }}>
                            {[b.class, b.section].filter(Boolean).join(' ') || '--'}
                          </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{b.id}</Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                        Geofence: {g ? `${g.school}${g.label ? ' - ' + g.label : ''}` : 'not linked'}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', display: readOnly ? 'none' : 'flex' }}>
                      <IconButton name="create-outline" color={colors.primary} label="Edit" onPress={() => startEdit(b)} />
                      <IconButton
                        name="trash-outline"
                        color={colors.red}
                        label="Delete"
                        onPress={() =>
                          Alert.alert('Delete beneficiary', `Remove ${b.school} ${b.class}?`, [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Delete', style: 'destructive', onPress: () => deleteRecord('beneficiaries', b.id).catch((e) => Alert.alert('Cannot delete', e.message || 'Please try again.')) },
                          ])
                        }
                      />
                    </View>
                  </View>
                </Card>
              );

              })}
          </View>
        );
      })}
      {!readOnly && (
      <ImportFromExcel label="beneficiaries" table="beneficiaries" columnsHint="School, Class, Section" />
      )}
    </ScrollView>
  );
}

const PILLARS = ['Values', 'Health and Hygiene', 'Soft Skills', 'Environment', 'Creativity', 'Others'];

function CategoriesTab() {
  const { db, addRecord, updateRecord, deleteRecord, nextId } = useData();
  const [pillar, setPillar] = useState(PILLARS[0]);
  const [topic, setTopic] = useState('OTHERS');
  const [subtopic, setSubtopic] = useState('OTHERS');
  const [saving, setSaving] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editPillar, setEditPillar] = useState(PILLARS[0]);
  const [editTopic, setEditTopic] = useState('');
  const [editSubtopic, setEditSubtopic] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Pillar-wise grouping: pillar name -> true when expanded (collapsed by default).
  const [openPillars, setOpenPillars] = useState({});

  // Known pillars in their standard order first, then any other pillar names
  // found in the data (e.g. from an Excel import) alphabetically. Within a
  // pillar: by topic, then sub-topic. Pillars with no records are left out.
  const pillarGroups = useMemo(() => {
    const byPillar = new Map();
    for (const c of db.categories) {
      const name = c.pillar || 'Others';
      if (!byPillar.has(name)) byPillar.set(name, []);
      byPillar.get(name).push(c);
    }
    const rank = (name) => {
      const i = PILLARS.indexOf(name);
      return i === -1 ? PILLARS.length : i;
    };
    return [...byPillar.entries()]
      .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
      .map(([name, rows]) => ({
        name,
        rows: rows.sort(
          (x, y) =>
            String(x.topic || '').localeCompare(String(y.topic || '')) ||
            String(x.subtopic || '').localeCompare(String(y.subtopic || ''))
        ),
      }));
  }, [db.categories]);

  const allPillarsOpen = pillarGroups.length > 0 && pillarGroups.every((g) => openPillars[g.name]);

  function togglePillar(name) {
    setOpenPillars((prev) => ({ ...prev, [name]: !prev[name] }));
  }
  function setAllPillars(open) {
    const next = {};
    pillarGroups.forEach((g) => (next[g.name] = open));
    setOpenPillars(next);
  }

  async function add() {
    setSaving(true);
    try {
      await addRecord('categories', {
        id: nextId('LSS-CAT', 'categories'),
        pillar,
        topic,
        subtopic,
      });
      setOpenPillars((prev) => ({ ...prev, [pillar]: true }));
      Alert.alert('Saved', 'Life skill category added.', [{ text: 'OK', onPress: () => setShowAdd(false) }]);
      setTopic('OTHERS');
      setSubtopic('OTHERS');
    } catch (e) {
      Alert.alert('Could not add', e.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(c) {
    setEditingId(c.id);
    setEditPillar(PILLARS.includes(c.pillar) ? c.pillar : PILLARS[0]);
    setEditTopic(c.topic || '');
    setEditSubtopic(c.subtopic || '');
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit() {
    setSavingEdit(true);
    try {
      await updateRecord('categories', editingId, { pillar: editPillar, topic: editTopic, subtopic: editSubtopic });
      setOpenPillars((prev) => ({ ...prev, [editPillar]: true }));
      Alert.alert('Saved', 'Life skill category updated.');
      setEditingId(null);
    } catch (e) {
      Alert.alert('Could not save', e.message || 'Please try again.');
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <ListHeader
        title="Life skills"
        count={db.categories.length}
        onAdd={() => setShowAdd(true)}
        addLabel="Add life skill"
      />

      <AddModal visible={showAdd} title="Add life skill category" onClose={() => setShowAdd(false)}>
        <SectionLabel>Pillar</SectionLabel>
        <Select value={pillar} onSelect={setPillar} options={PILLARS.map((p) => ({ value: p, label: p }))} />
        <Field label="Topic (Category 2)" value={topic} onChangeText={setTopic} placeholder="OTHERS" />
        <Field label="Sub-topic (Category 3, optional)" value={subtopic} onChangeText={setSubtopic} placeholder="OTHERS" />
        <PrimaryButton title={saving ? 'Saving...' : 'Add Life Skill'} onPress={add} disabled={saving} />
      </AddModal>

      {pillarGroups.length > 0 && (
        <View style={{ alignItems: 'flex-end', marginBottom: spacing.sm }}>
          <TouchableOpacity onPress={() => setAllPillars(!allPillarsOpen)}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
              {allPillarsOpen ? 'Collapse all' : 'Expand all'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {pillarGroups.map((g) => {
        const open = Boolean(openPillars[g.name]);
        return (
          <View key={g.name}>
            <TouchableOpacity
              onPress={() => togglePillar(g.name)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${g.name}, ${g.rows.length} life skills`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: colors.chipBg,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 10,
                paddingVertical: spacing.md,
                paddingHorizontal: spacing.md,
                marginBottom: spacing.sm,
              }}
            >
              <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.text} />
              <Text style={{ flex: 1, marginLeft: spacing.sm, fontWeight: '800', color: colors.text, fontSize: 15 }} numberOfLines={1}>
                {g.name}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {g.rows.length} topic{g.rows.length === 1 ? '' : 's'}
              </Text>
            </TouchableOpacity>

            {open &&
              g.rows.map((c) =>
                editingId === c.id ? (
                  <Card key={c.id}>
                    <SectionLabel>Edit category</SectionLabel>
                    <SectionLabel>Pillar</SectionLabel>
                    <Select value={editPillar} onSelect={setEditPillar} options={PILLARS.map((p) => ({ value: p, label: p }))} />
                    <Field label="Topic (Category 2)" value={editTopic} onChangeText={setEditTopic} />
                    <Field label="Sub-topic (Category 3, optional)" value={editSubtopic} onChangeText={setEditSubtopic} />
                    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                      <View style={{ flex: 1 }}>
                        <PrimaryButton title={savingEdit ? 'Saving...' : 'Save'} onPress={saveEdit} disabled={savingEdit} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <SecondaryButton title="Cancel" onPress={cancelEdit} />
                      </View>
                    </View>
                  </Card>
                ) : (
                  <Card key={c.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <View style={{ flex: 1, marginRight: spacing.sm }}>
                        <Text style={{ fontWeight: '700', color: colors.text }}>
                          {c.topic}
                          {c.subtopic ? ` / ${c.subtopic}` : ''}
                        </Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{c.id}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                        <IconButton name="create-outline" color={colors.primary} label="Edit" onPress={() => startEdit(c)} />
                        <IconButton
                          name="trash-outline"
                          color={colors.red}
                          label="Delete"
                          onPress={() =>
                            Alert.alert('Delete category', `Remove ${c.pillar} / ${c.topic}?`, [
                              { text: 'Cancel', style: 'cancel' },
                              { text: 'Delete', style: 'destructive', onPress: () => deleteRecord('categories', c.id).catch((e) => Alert.alert('Cannot delete', e.message || 'Please try again.')) },
                            ])
                          }
                        />
                      </View>
                    </View>
                  </Card>
                )
              )}
          </View>
        );
      })}
      <ImportFromExcel label="categories" table="categories" columnsHint="Pillar, Topic, Subtopic" />
    </ScrollView>
  );
}

function GeoTab() {
  const { db, addRecord, updateRecord, deleteRecord, nextId } = useData();
  const { currentUser } = useAuth();
  const readOnly = !isFullAdmin(currentUser?.role); // Programme Admin: view only
  const [school, setSchool] = useState('');
  const [label, setLabel] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState('150');
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editLabel, setEditLabel] = useState('');
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');
  const [editRadius, setEditRadius] = useState('150');
  const [savingEdit, setSavingEdit] = useState(false);
  const [locatingEdit, setLocatingEdit] = useState(false);

  // Fetches the device position and hands it to `apply`. Shared by the Add
  // popup (fills lat/lng) and the inline Edit form (fills editLat/editLng).
  async function fetchCurrentLocation(apply, setBusy) {
    setBusy(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Location permission needed', 'Enable location access to pick up your current position.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      apply(String(pos.coords.latitude), String(pos.coords.longitude));
    } catch (e) {
      Alert.alert('Could not get location', e.message || 'Please try again, or enter coordinates manually.');
    } finally {
      setBusy(false);
    }
  }

  function useCurrentLocation() {
    return fetchCurrentLocation((la, ln) => { setLat(la); setLng(ln); }, setLocating);
  }

  function useCurrentLocationForEdit() {
    return fetchCurrentLocation((la, ln) => { setEditLat(la); setEditLng(ln); }, setLocatingEdit);
  }

  // Note: the Add-geofence form opens in a popup. Tapping "+" fills in the
  // device's current location automatically (see onAdd below), so adding a
  // geofence from the actual site still needs no manual coordinate entry.

  async function add() {
    if (!school || !lat || !lng) return Alert.alert('Missing fields', 'School, latitude and longitude are required.');
    setSaving(true);
    try {
      await addRecord('geo', {
        id: nextId('GEO', 'geo'),
        school,
        label,
        lat: Number(lat),
        lng: Number(lng),
        radiusMeters: Number(radius) || 150,
      });
      Alert.alert('Saved', 'Geofence added.', [{ text: 'OK', onPress: () => setShowAdd(false) }]);
      setSchool('');
      setLabel('');
      setLat('');
      setLng('');
    } catch (e) {
      Alert.alert('Could not add', e.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(g) {
    setEditingId(g.id);
    setEditLabel(g.label || '');
    setEditLat(String(g.lat));
    setEditLng(String(g.lng));
    setEditRadius(String(g.radiusMeters));
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit() {
    if (!editLat || !editLng) return Alert.alert('Missing fields', 'Latitude and longitude are required.');
    setSavingEdit(true);
    try {
      await updateRecord('geo', editingId, {
        label: editLabel,
        lat: Number(editLat),
        lng: Number(editLng),
        radiusMeters: Number(editRadius) || 150,
      });
      Alert.alert('Saved', 'Geofence updated.');
      setEditingId(null);
    } catch (e) {
      Alert.alert('Could not save', e.message || 'Please try again.');
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <ListHeader
        readOnly={readOnly}
        title="Geofences"
        count={db.geo.length}
        onAdd={() => {
          setShowAdd(true);
          useCurrentLocation();
        }}
        addLabel="Add geofence"
      />

      <AddModal visible={showAdd} title="Add geofence" onClose={() => setShowAdd(false)}>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
          A school can have more than one geofence -- e.g. different blocks.
          Use the label to tell them apart when assigning one to a beneficiary.
        </Text>
        <Field label="School" value={school} onChangeText={setSchool} placeholder="School name" />
        <Field label="Label (optional)" value={label} onChangeText={setLabel} placeholder="e.g. Block A" />
        <SecondaryButton
          title={locating ? 'Getting current location...' : 'Use current location'}
          onPress={useCurrentLocation}
          disabled={locating}
          style={{ marginBottom: spacing.md }}
        />
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Field label="Latitude" value={lat} onChangeText={setLat} keyboardType="decimal-pad" placeholder="13.034300" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Longitude" value={lng} onChangeText={setLng} keyboardType="decimal-pad" placeholder="80.254500" />
          </View>
        </View>
        <Field label="Radius (metres)" value={radius} onChangeText={setRadius} keyboardType="number-pad" />
        <PrimaryButton title={saving ? 'Saving...' : 'Add geofence'} onPress={add} disabled={saving} />
      </AddModal>

      {[...db.geo]
        .sort(
          (a, b) =>
            String(a.school || '').localeCompare(String(b.school || ''), undefined, { sensitivity: 'base', numeric: true }) ||
            String(a.label || '').localeCompare(String(b.label || ''), undefined, { sensitivity: 'base', numeric: true })
        )
        .map((g) =>
        editingId === g.id ? (
          <Card key={g.id}>
            <SectionLabel>Edit geofence -- {g.school}</SectionLabel>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm }}>
              School name can't be changed here -- delete and re-add if it was mistyped.
            </Text>
            <Field label="Label (optional)" value={editLabel} onChangeText={setEditLabel} placeholder="e.g. Block A" />
            <SecondaryButton
              title={locatingEdit ? 'Getting current location...' : 'Use current location'}
              onPress={useCurrentLocationForEdit}
              disabled={locatingEdit}
              style={{ marginBottom: spacing.md }}
            />
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Field label="Latitude" value={editLat} onChangeText={setEditLat} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Longitude" value={editLng} onChangeText={setEditLng} keyboardType="decimal-pad" />
              </View>
            </View>
            <Field label="Radius (metres)" value={editRadius} onChangeText={setEditRadius} keyboardType="number-pad" />
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton title={savingEdit ? 'Saving...' : 'Save'} onPress={saveEdit} disabled={savingEdit} />
              </View>
              <View style={{ flex: 1 }}>
                <SecondaryButton title="Cancel" onPress={cancelEdit} />
              </View>
            </View>
          </Card>
        ) : (
          <Card key={g.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, marginRight: spacing.sm }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>
                  {g.school}{g.label ? ` -- ${g.label}` : ''}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {Number(g.lat).toFixed(6)}, {Number(g.lng).toFixed(6)} - {g.radiusMeters}m
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', display: readOnly ? 'none' : 'flex' }}>
                <IconButton name="create-outline" color={colors.primary} label="Edit" onPress={() => startEdit(g)} />
                <IconButton
                  name="trash-outline"
                  color={colors.red}
                  label="Delete"
                  onPress={() =>
                    Alert.alert('Delete geofence', `Remove ${g.school}${g.label ? ` (${g.label})` : ''}?`, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => deleteRecord('geo', g.id).catch((e) => Alert.alert('Cannot delete', e.message || 'Please try again.')) },
                    ])
                  }
                />
              </View>
            </View>
          </Card>
        )
      )}
      {!readOnly && (
      <ImportFromExcel label="geo" table="geo" columnsHint="School, Label, Latitude, Longitude, Radius Meters" />
      )}
    </ScrollView>
  );
}



function SystemParametersTab() {
  const { db, updateSystemParameters, refresh } = useData();

  const params = db.systemParameters || {};

  const [productType, setProductType] = useState(params.productType || '');
  const [orgName, setOrgName] = useState(params.orgName || '');
  const [maxNamedUsers, setMaxNamedUsers] = useState(
    params.maxNamedUsers != null ? String(params.maxNamedUsers) : ''
  );
  const [validityEnd, setValidityEnd] = useState(
    params.productValidityEnd || ''
  );

  const [gpsEnabled, setGpsEnabled] = useState(
    params.gpsOnBeneficiary !== false
  );
  const [faceEnabled, setFaceEnabled] = useState(
    params.facilitatorFaceRecognitionEnabled !== false
  );
  const [loginByEmail, setLoginByEmail] = useState(
    params.loginByEmail === true
  );
  const [uploadTypes, setUploadTypes] = useState(
    params.allowedUploadTypes || ['photo', 'pdf', 'ppt']
  );

  const [saving, setSaving] = useState(false);

  async function save(parameter, value, label) {
    setSaving(true);
    try {
      await updateSystemParameters({ [parameter]: value });
      Alert.alert('Saved', `${label} updated successfully.`);
    } catch (e) {
      Alert.alert('Could not save setting', e.message || 'Please try again.');
      try {
        await refresh();
      } catch (_) {}
    } finally {
      setSaving(false);
    }
  }

  async function saveGeneralSettings() {
    if (maxNamedUsers && (
      !Number.isInteger(Number(maxNamedUsers)) ||
      Number(maxNamedUsers) <= 0
    )) {
      return Alert.alert(
        'Invalid value',
        'Maximum named users must be a positive whole number.'
      );
    }

    if (validityEnd && !/^\d{4}-\d{2}-\d{2}$/.test(validityEnd)) {
      return Alert.alert(
        'Invalid date',
        'Enter the validity date in YYYY-MM-DD format.'
      );
    }

    setSaving(true);
    try {
      const settings = [
        ['productType', productType || null],
        ['orgName', orgName || null],
        ['maxNamedUsers', maxNamedUsers ? Number(maxNamedUsers) : null],
        ['productValidityEnd', validityEnd || null],
      ];

      for (const [key, value] of settings) {
        await updateSystemParameters({ [key]: value });
      }

      Alert.alert('Saved', 'Organisation and product settings updated.');
    } catch (e) {
      Alert.alert('Could not save settings', e.message || 'Please try again.');
      try {
        await refresh();
      } catch (_) {}
    } finally {
      setSaving(false);
    }
  }

  function toggleUploadType(type) {
    const next = uploadTypes.includes(type)
      ? uploadTypes.filter((item) => item !== type)
      : [...uploadTypes, type];

    setUploadTypes(next);
    save('allowedUploadTypes', next, 'Allowed upload types');
  }

  function reset() {
    Alert.alert(
      'Reset system parameters',
      'Restore the default switches and upload types? GPS verification and face recognition will be enabled. Organisation and product details will be preserved.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          onPress: async () => {
            setSaving(true);
            try {
              await updateSystemParameters({ gpsOnBeneficiary: true });
              await updateSystemParameters({
                facilitatorFaceRecognitionEnabled: true,
              });
              await updateSystemParameters({ loginByEmail: false });
              await updateSystemParameters({
                allowedUploadTypes: ['photo', 'pdf', 'ppt'],
              });

              setGpsEnabled(true);
              setFaceEnabled(true);
              setLoginByEmail(false);
              setUploadTypes(['photo', 'pdf', 'ppt']);

              Alert.alert('Reset complete', 'Default settings restored.');
            } catch (e) {
              Alert.alert(
                'Could not reset settings',
                e.message || 'Please try again.'
              );
              try {
                await refresh();
              } catch (_) {}
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: spacing.xl }}
    >
      <Card>
        <SectionLabel>Organisation and product</SectionLabel>

        <Field
          label="Product type"
          value={productType}
          onChangeText={setProductType}
          placeholder="e.g. Maitri LSP"
        />

        <Field
          label="Organisation name"
          value={orgName}
          onChangeText={setOrgName}
          placeholder="Enter organisation name"
        />

        <Field
          label="Maximum named users"
          value={maxNamedUsers}
          onChangeText={setMaxNamedUsers}
          keyboardType="number-pad"
          placeholder="Leave blank if unlimited"
        />

        <DateField
          label="Product validity end date"
          value={validityEnd}
          onChange={setValidityEnd}
          placeholder="YYYY-MM-DD"
        />

        <PrimaryButton
          title={saving ? 'Saving...' : 'Save product settings'}
          onPress={saveGeneralSettings}
          disabled={saving}
        />
      </Card>

      <Card>
        <SectionLabel>Login settings</SectionLabel>

        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <View style={{ flex: 1, paddingRight: spacing.md }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
              Login by email
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
              Allow users to log in using their email address.
            </Text>
          </View>
          <Switch
            value={loginByEmail}
            onValueChange={(value) => {
              setLoginByEmail(value);
              save('loginByEmail', value, 'Login by email');
            }}
            disabled={saving}
            trackColor={{ false: colors.border, true: colors.primary }}
          />
        </View>
      </Card>

      <Card>
        <SectionLabel>Allowed upload file types</SectionLabel>
        <Text style={{
          color: colors.textMuted,
          fontSize: 12,
          marginBottom: spacing.md,
        }}>
          Select the file types users are allowed to upload.
        </Text>

        {[
          { key: 'photo', label: 'Photos', icon: 'image-outline' },
          { key: 'pdf', label: 'PDF documents', icon: 'document-text-outline' },
          { key: 'ppt', label: 'PowerPoint presentations', icon: 'easel-outline' },
        ].map((item) => (
          <View
            key={item.key}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: spacing.md,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
              <Ionicons
                name={item.icon}
                size={20}
                color={colors.textMuted}
                style={{ marginRight: spacing.sm }}
              />
              <Text style={{ color: colors.text, fontWeight: '600' }}>
                {item.label}
              </Text>
            </View>
            <Switch
              value={uploadTypes.includes(item.key)}
              onValueChange={() => toggleUploadType(item.key)}
              disabled={saving}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
        ))}
      </Card>

      <Card>
        <SectionLabel>Facilitator attendance</SectionLabel>

        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <View style={{ flex: 1, paddingRight: spacing.md }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
              GPS location verification
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
              When enabled, facilitators must be inside a registered geofence to check in. When disabled, they select the beneficiary manually and location-based auto time-out is disabled.
            </Text>
          </View>
          <Switch
            value={gpsEnabled}
            onValueChange={(value) => {
              setGpsEnabled(value);
              save('gpsOnBeneficiary', value, 'GPS attendance verification');
            }}
            disabled={saving}
            trackColor={{ false: colors.border, true: colors.primary }}
          />
        </View>

        <Text style={{
          color: gpsEnabled ? colors.green : colors.amber,
          fontWeight: '700',
          marginTop: spacing.sm,
        }}>
          GPS verification: {gpsEnabled ? 'Enabled' : 'Disabled'}
        </Text>

        <View style={{ height: spacing.lg }} />

        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <View style={{ flex: 1, paddingRight: spacing.md }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>
              Face recognition
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
              When enabled, facilitators must complete the face check before marking attendance time in. When disabled, the face check is skipped.
            </Text>
          </View>
          <Switch
            value={faceEnabled}
            onValueChange={(value) => {
              setFaceEnabled(value);
              save('facilitatorFaceRecognitionEnabled', value, 'Face recognition');
            }}
            disabled={saving}
            trackColor={{ false: colors.border, true: colors.primary }}
          />
        </View>

        <Text style={{
          color: faceEnabled ? colors.green : colors.amber,
          fontWeight: '700',
          marginTop: spacing.sm,
        }}>
          Face recognition: {faceEnabled ? 'Enabled' : 'Disabled'}
        </Text>
      </Card>

      <Card>
        <SectionLabel>Reset parameters</SectionLabel>
        <Text style={{
          color: colors.textMuted,
          fontSize: 12,
          marginBottom: spacing.md,
        }}>
          Restore default login, attendance and upload settings. Organisation and product details will remain unchanged.
        </Text>
        <SecondaryButton
          title="Reset to defaults"
          onPress={reset}
          disabled={saving}
        />
      </Card>
    </ScrollView>
  );
}