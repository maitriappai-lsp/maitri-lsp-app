// SCREEN (Admin): Search.
//
// A generic search/view/export/delete tool across every data table in the
// app (Geo, Attendance, Schedule, Sessions, Resources, Beneficiaries, Life
// Skills Categories, Uploads, Content) -- one tab per table, rather than a
// bespoke screen per table.
//
// Each tab has: a free-text search across every field of that table
// (including resolved names for linked records, e.g. searching a
// facilitator's name finds their attendance rows, not just their own
// Resources row); a From/To date range filter, shown only for tables that
// actually have a meaningful date field; and a checkbox-style multi-select
// over the results.
//
// Export and Delete both follow the same rule: if any rows are selected,
// the action applies to exactly those rows. If none are selected, it
// applies to every row in that table -- not just what the current
// search/filter happens to be showing. This is a deliberate, explicit
// default (confirmed with an exact count before anything happens), not an
// accident of "select all visible".
//
// All the data this screen searches is already loaded client-side (the
// whole `db` from data/store.js), so filtering itself needs no network
// calls. Only Export (GET /api/export/table/:table) and Delete (the
// existing generic DELETE /api/:table/:id, one call per row) touch the
// network.
import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Alert, ActivityIndicator, FlatList, ScrollView, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useData } from '../../data/store';
import { useAuth } from '../../context/AuthContext';
import { isFullAdmin } from '../../utils/roles';
import { apiGet } from '../../data/api';
import { Screen, Card, Chip, Field, DateField, PrimaryButton, SecondaryButton } from '../../components/UI';
import { colors, spacing } from '../../theme';
import { latestFirst, newestFirstById, upcomingThenPast } from '../../utils/sort';

// ---- Small shared label resolvers (FK id -> readable text) -----------------

function resourceName(db, id) {
  return db.resources.find((r) => r.id === id)?.name || (id ? `(unknown: ${id})` : '--');
}
function beneficiaryLabel(db, id) {
  const b = db.beneficiaries.find((x) => x.id === id);
  if (!b) return id ? `(unknown: ${id})` : '--';
  return `${b.school}${b.class ? ' - ' + b.class : ''}${b.section ? ' ' + b.section : ''}`;
}
function categoryLabel(db, id) {
  const c = db.categories.find((x) => x.id === id);
  if (!c) return id ? `(unknown: ${id})` : '--';
  return `${c.pillar}${c.topic ? ' / ' + c.topic : ''}`;
}
function geoLabel(db, id) {
  const g = db.geo.find((x) => x.id === id);
  if (!g) return id ? `(unknown: ${id})` : '--';
  return `${g.school}${g.label ? ' - ' + g.label : ''}`;
}

// Generic "camelCaseKey" -> "Camel Case Key" for the detail view, so every
// field is shown even for ones no table config specifically labels.
function friendlyKey(key) {
  const spaced = key.replace(/([A-Z])/g, ' $1').trim();
  const words = spaced.split(' ').map((w) => (w.toLowerCase() === 'id' ? 'ID' : w[0].toUpperCase() + w.slice(1)));
  return words.join(' ');
}

// Fields every table's detail view skips resolving to an FK label (shown
// raw instead), and fields hidden entirely (internal/sensitive/redundant).
const FK_RESOLVERS = {
  beneficiaryId: beneficiaryLabel,
  facilitatorId: resourceName,
  assistantId: resourceName,
  resourceId: resourceName,
  loggedBy: resourceName,
  overriddenBy: resourceName,
  uploadedBy: resourceName,
  categoryId: categoryLabel,
  geoId: geoLabel,
};
const HIDDEN_DETAIL_FIELDS = new Set(['passwordHash', 'attendanceId']);

function renderDetailValue(key, value, db) {
  if (value === null || value === undefined || value === '') return '--';
  const resolver = FK_RESOLVERS[key];
  if (resolver) return resolver(db, value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

// ---- Per-table configuration ----------------------------------------------
// dbKey: the key in `db` (and the generic table name the API expects).
// dateField: which field a From/To filter applies to -- null hides the
// date-range controls for that tab entirely.
// searchText: every value worth matching against, including resolved FK
// labels (so e.g. a facilitator's name finds their attendance rows).
// sort: list order (newest first; the Schedule tab lists upcoming soonest first).
// summary: the one-line list-row text.

const TABLE_CONFIGS = [
  {
    key: 'geo',
    dbKey: 'geo',
    label: 'Geo',
    sort: newestFirstById,
    dateField: null,
    searchText: (r) => [r.school, r.label, r.radiusMeters, r.lat, r.lng].filter(Boolean).join(' '),
    summary: (r) => `${r.school}${r.label ? ' - ' + r.label : ''} \u00b7 ${r.radiusMeters}m radius`,
  },
  {
    key: 'attendance',
    dbKey: 'attendance',
    label: 'Attendance',
    sort: latestFirst('timeIn'),
    dateField: 'date',
    searchText: (r, db) =>
      [beneficiaryLabel(db, r.beneficiaryId), resourceName(db, r.facilitatorId), r.date, r.timeIn, r.timeOut, r.overrideReason]
        .filter(Boolean)
        .join(' '),
    summary: (r, db) =>
      `${beneficiaryLabel(db, r.beneficiaryId)} \u00b7 ${resourceName(db, r.facilitatorId)} \u00b7 ${r.date} \u00b7 ${r.timeIn || '--'}-${r.timeOut || '--'}`,
  },
  {
    key: 'schedule',
    dbKey: 'schedule',
    label: 'Schedule',
    sort: upcomingThenPast,
    dateField: 'date',
    searchText: (r, db) =>
      [
        beneficiaryLabel(db, r.beneficiaryId),
        resourceName(db, r.facilitatorId),
        r.assistantId && resourceName(db, r.assistantId),
        r.date,
        r.time,
        categoryLabel(db, r.categoryId),
      ]
        .filter(Boolean)
        .join(' '),
    summary: (r, db) => `${beneficiaryLabel(db, r.beneficiaryId)} \u00b7 ${resourceName(db, r.facilitatorId)} \u00b7 ${r.date} ${r.time || ''}`,
  },
  {
    key: 'psr',
    dbKey: 'psr',
    label: 'Sessions',
    sort: latestFirst('timeIn'),
    dateField: 'date',
    searchText: (r, db) =>
      [
        beneficiaryLabel(db, r.beneficiaryId),
        resourceName(db, r.facilitatorId),
        r.assistantId && resourceName(db, r.assistantId),
        r.date,
        categoryLabel(db, r.categoryId),
        r.rag,
        r.trackerRagStatus,
        r.trackerRemarks,
        r.facilitatorFeedback,
        r.schoolFeedback,
        r.externalOrgName,
        r.externalResources,
      ]
        .filter(Boolean)
        .join(' '),
    summary: (r, db) =>
      `${beneficiaryLabel(db, r.beneficiaryId)} \u00b7 ${r.date} \u00b7 ${categoryLabel(db, r.categoryId)} \u00b7 RAG: ${r.rag || '--'} \u00b7 Tracker RAG: ${r.trackerRagStatus || '--'}`,
  },
  {
    key: 'resources',
    dbKey: 'resources',
    label: 'Resources',
    sort: newestFirstById,
    dateField: 'contractStart',
    searchText: (r) => [r.name, r.phone, r.email, r.address, r.type, r.role, r.bloodGroup, r.emergencyContact].filter(Boolean).join(' '),
    summary: (r) => `${r.name} \u00b7 ${r.role || '--'} \u00b7 ${r.phone || '--'}${r.active === false ? ' \u00b7 Inactive' : ''}`,
  },
  {
    key: 'beneficiaries',
    dbKey: 'beneficiaries',
    label: 'Beneficiaries',
    sort: newestFirstById,
    dateField: null,
    searchText: (r, db) => [r.school, r.class, r.section, geoLabel(db, r.geoId)].filter(Boolean).join(' '),
    summary: (r) => `${r.school}${r.class ? ' \u00b7 ' + r.class : ''}${r.section ? ' ' + r.section : ''}`,
  },
  {
    key: 'categories',
    dbKey: 'categories',
    label: 'Life Skills',
    sort: newestFirstById,
    dateField: null,
    searchText: (r) => [r.pillar, r.topic, r.subtopic].filter(Boolean).join(' '),
    summary: (r) => `${r.pillar}${r.topic ? ' / ' + r.topic : ''}${r.subtopic && r.subtopic !== 'OTHERS' ? ' / ' + r.subtopic : ''}`,
  },
  {
    key: 'uploads',
    dbKey: 'uploads',
    label: 'Uploads',
    sort: latestFirst(null),
    dateField: 'date',
    searchText: (r, db) =>
      [r.fileName, r.description, beneficiaryLabel(db, r.beneficiaryId), resourceName(db, r.facilitatorId), categoryLabel(db, r.categoryId), r.date]
        .filter(Boolean)
        .join(' '),
    summary: (r, db) => `${r.fileName} \u00b7 ${beneficiaryLabel(db, r.beneficiaryId)} \u00b7 ${r.date}`,
  },
  {
    key: 'content',
    dbKey: 'content',
    label: 'Content',
    sort: latestFirst(null),
    dateField: 'date',
    searchText: (r, db) =>
      [r.title, r.fileType, r.gradeLevel, categoryLabel(db, r.categoryId), resourceName(db, r.uploadedBy), r.date]
        .filter(Boolean)
        .join(' '),
    // Searching exactly "primary" or "middle" means "content marked for that
    // level", not "files with that word in the name". Anything else falls
    // back to the normal text search (which also includes the level).
    matchQuery: (r, q) => (q === 'primary' || q === 'middle' ? (r.gradeLevel || '').toLowerCase() === q : undefined),
    summary: (r, db) => `${r.title} \u00b7 ${r.fileType || '--'}${r.gradeLevel ? ' \u00b7 ' + r.gradeLevel : ''} \u00b7 ${r.date}`,
  },
];

// ---- Table-view columns per tab -------------------------------------------
// label / width (px) / get(row, db) -> text. Widths are fixed so the header
// and every row line up; the table scrolls sideways when wider than the screen.
const yesNo = (v) => (v === true ? 'Yes' : v === false ? 'No' : '');
const TABLE_COLUMNS = {
  geo: [
    { label: 'School', width: 170, get: (r) => r.school },
    { label: 'Label', width: 130, get: (r) => r.label },
    { label: 'Radius (m)', width: 80, get: (r) => r.radiusMeters },
    { label: 'Latitude', width: 90, get: (r) => r.lat },
    { label: 'Longitude', width: 90, get: (r) => r.lng },
  ],
  attendance: [
    { label: 'Date', width: 92, get: (r) => r.date },
    { label: 'Beneficiary', width: 190, get: (r, db) => beneficiaryLabel(db, r.beneficiaryId) },
    { label: 'Facilitator', width: 130, get: (r, db) => resourceName(db, r.facilitatorId) },
    { label: 'In', width: 64, get: (r) => r.timeIn },
    { label: 'Out', width: 64, get: (r) => r.timeOut },
    { label: 'Geo verified', width: 84, get: (r) => yesNo(r.geoVerified) },
  ],
  schedule: [
    { label: 'Date', width: 92, get: (r) => r.date },
    { label: 'Time', width: 64, get: (r) => r.time },
    { label: 'Beneficiary', width: 190, get: (r, db) => beneficiaryLabel(db, r.beneficiaryId) },
    { label: 'Facilitator', width: 130, get: (r, db) => resourceName(db, r.facilitatorId) },
    { label: 'Assistant', width: 120, get: (r, db) => (r.assistantId ? resourceName(db, r.assistantId) : '') },
    { label: 'Category', width: 190, get: (r, db) => categoryLabel(db, r.categoryId) },
  ],
  psr: [
    { label: 'Date', width: 92, get: (r) => r.date },
    { label: 'Beneficiary', width: 190, get: (r, db) => beneficiaryLabel(db, r.beneficiaryId) },
    { label: 'Facilitator', width: 130, get: (r, db) => resourceName(db, r.facilitatorId) },
    { label: 'Category', width: 190, get: (r, db) => categoryLabel(db, r.categoryId) },
    { label: 'RAG', width: 64, get: (r) => r.rag },
    { label: 'Tracker RAG', width: 90, get: (r) => r.trackerRagStatus },
    { label: 'Present', width: 64, get: (r) => r.studentsPresent },
  ],
  resources: [
    { label: 'Name', width: 150, get: (r) => r.name },
    { label: 'Role', width: 110, get: (r) => r.role },
    { label: 'Type', width: 90, get: (r) => r.type },
    { label: 'Phone', width: 110, get: (r) => r.phone },
    { label: 'Email', width: 180, get: (r) => r.email },
    { label: 'Contract start', width: 96, get: (r) => r.contractStart },
    { label: 'Contract end', width: 96, get: (r) => r.contractEnd },
    { label: 'Status', width: 72, get: (r) => (r.active === false ? 'Inactive' : 'Active') },
  ],
  beneficiaries: [
    { label: 'School', width: 180, get: (r) => r.school },
    { label: 'Class', width: 80, get: (r) => r.class },
    { label: 'Section', width: 72, get: (r) => r.section },
    { label: 'Geofence', width: 180, get: (r, db) => (r.geoId ? geoLabel(db, r.geoId) : '') },
  ],
  categories: [
    { label: 'Pillar', width: 130, get: (r) => r.pillar },
    { label: 'Topic', width: 180, get: (r) => r.topic },
    { label: 'Sub-topic', width: 160, get: (r) => r.subtopic },
  ],
  uploads: [
    { label: 'Date', width: 92, get: (r) => r.date },
    { label: 'File', width: 170, get: (r) => r.fileName },
    { label: 'Beneficiary', width: 190, get: (r, db) => beneficiaryLabel(db, r.beneficiaryId) },
    { label: 'Facilitator', width: 130, get: (r, db) => resourceName(db, r.facilitatorId) },
    { label: 'Category', width: 190, get: (r, db) => categoryLabel(db, r.categoryId) },
    { label: 'Description', width: 170, get: (r) => r.description },
  ],
  content: [
    { label: 'Date', width: 92, get: (r) => r.date },
    { label: 'Title', width: 190, get: (r) => r.title },
    { label: 'Type', width: 64, get: (r) => r.fileType },
    { label: 'Level', width: 72, get: (r) => r.gradeLevel },
    { label: 'Category', width: 190, get: (r, db) => categoryLabel(db, r.categoryId) },
    { label: 'Uploaded by', width: 130, get: (r, db) => (r.uploadedBy ? resourceName(db, r.uploadedBy) : '') },
  ],
};
const SELECT_COL_WIDTH = 40;

export default function SearchScreen() {
  const { db, deleteRecord } = useData();
  const { currentUser } = useAuth();
  const canDelete = isFullAdmin(currentUser?.role); // Programme Admin: Search is read/export only
  const [activeKey, setActiveKey] = useState(TABLE_CONFIGS[0].key);
  const [query, setQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [expandedId, setExpandedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'list'
  const [detailItem, setDetailItem] = useState(null); // row shown in the details sheet (table view)

  const config = TABLE_CONFIGS.find((c) => c.key === activeKey);
  const columns = TABLE_COLUMNS[config.key] || [];
  const tableWidth = SELECT_COL_WIDTH + columns.reduce((sum, c) => sum + c.width, 0);

  function switchTable(key) {
    setActiveKey(key);
    setQuery('');
    setFromDate('');
    setToDate('');
    setSelectedIds(new Set());
    setExpandedId(null);
    setDetailItem(null);
  }

  const allRows = db[config.dbKey] || [];

  const filtered = useMemo(() => {
    let rows = allRows;
    if (config.dateField && (fromDate || toDate)) {
      rows = rows.filter((r) => {
        const d = r[config.dateField];
        if (!d) return false;
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      });
    }
    const q = query.trim().toLowerCase();
    if (q) {
      rows = rows.filter((r) => {
        const decided = config.matchQuery ? config.matchQuery(r, q) : undefined;
        return decided !== undefined ? decided : config.searchText(r, db).toLowerCase().includes(q);
      });
    }
    return rows.slice().sort(config.sort);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRows, query, fromDate, toDate, config]);

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function selectAllShown() {
    setSelectedIds(new Set(filtered.map((r) => r.id)));
  }
  function clearSelection() {
    setSelectedIds(new Set());
  }

  // Which other tables point at a row in this table, and the field they
  // use to do it. Checked before any delete, so deleting (say) a
  // Beneficiary that still has Attendance/Schedule/Sessions/Uploads rows
  // is blocked outright rather than silently orphaning those rows (the
  // database itself just sets the link to null on delete, which is not
  // the same as the data staying meaningful).
  const DEPENDENTS = {
    geo: [{ childDbKey: 'beneficiaries', childField: 'geoId', label: 'Beneficiaries' }],
    beneficiaries: [
      { childDbKey: 'attendance', childField: 'beneficiaryId', label: 'Attendance' },
      { childDbKey: 'schedule', childField: 'beneficiaryId', label: 'Schedule' },
      { childDbKey: 'psr', childField: 'beneficiaryId', label: 'Sessions' },
      { childDbKey: 'uploads', childField: 'beneficiaryId', label: 'Uploads' },
    ],
    categories: [
      { childDbKey: 'schedule', childField: 'categoryId', label: 'Schedule' },
      { childDbKey: 'psr', childField: 'categoryId', label: 'Sessions' },
      { childDbKey: 'uploads', childField: 'categoryId', label: 'Uploads' },
      { childDbKey: 'content', childField: 'categoryId', label: 'Content' },
    ],
    resources: [
      { childDbKey: 'attendance', childField: 'facilitatorId', label: 'Attendance' },
      { childDbKey: 'schedule', childField: 'facilitatorId', label: 'Schedule' },
      { childDbKey: 'psr', childField: 'facilitatorId', label: 'Sessions' },
      { childDbKey: 'schedule', childField: 'assistantId', label: 'Schedule (as assistant)' },
      { childDbKey: 'psr', childField: 'assistantId', label: 'Sessions (as assistant)' },
      { childDbKey: 'uploads', childField: 'facilitatorId', label: 'Uploads' },
      { childDbKey: 'content', childField: 'uploadedBy', label: 'Content (uploaded by)' },
    ],
    attendance: [{ childDbKey: 'psr', childField: 'attendanceId', label: 'Sessions' }],
  };

  // Splits a candidate id list into those safe to delete and those with at
  // least one dependent elsewhere, plus a per-child-table count across all
  // blocked ids combined (so the warning says e.g. "34 Attendance, 20
  // Sessions" rather than a confusing per-row breakdown).
  function splitByDependents(ids) {
    const rules = DEPENDENTS[config.dbKey];
    if (!rules || rules.length === 0) return { deletable: ids, blocked: [], blockedCounts: [] };

    const idSet = new Set(ids);
    const blocked = new Set();
    const counts = [];
    for (const rule of rules) {
      const childRows = db[rule.childDbKey] || [];
      const matching = childRows.filter((r) => idSet.has(r[rule.childField]));
      matching.forEach((r) => blocked.add(r[rule.childField]));
      if (matching.length > 0) counts.push({ label: rule.label, count: matching.length });
    }
    return {
      deletable: ids.filter((id) => !blocked.has(id)),
      blocked: ids.filter((id) => blocked.has(id)),
      blockedCounts: counts,
    };
  }

  async function doDelete(ids) {
    setBusy(true);
    const failed = [];
    const CHUNK = 8;
    for (let i = 0; i < ids.length; i += CHUNK) {
      const batch = ids.slice(i, i + CHUNK);
      await Promise.all(
        batch.map((id) =>
          deleteRecord(config.dbKey, id).catch(() => {
            failed.push(id);
          })
        )
      );
    }
    setBusy(false);
    setSelectedIds(new Set());
    if (failed.length > 0) {
      Alert.alert('Some records could not be deleted', `${ids.length - failed.length} of ${ids.length} deleted. ${failed.length} failed -- they may be referenced elsewhere.`);
    } else {
      Alert.alert('Deleted', `${ids.length} record(s) removed from ${config.label}.`);
    }
  }

  function handleDeletePress() {
    const candidateIds = selectedIds.size > 0 ? [...selectedIds] : allRows.map((r) => r.id);
    if (candidateIds.length === 0) return Alert.alert('Nothing to delete', `${config.label} has no records.`);

    const { deletable, blocked, blockedCounts } = splitByDependents(candidateIds);
    const usingSelection = selectedIds.size > 0;

    if (blocked.length > 0) {
      const breakdown = blockedCounts.map((c) => `${c.count} ${c.label}`).join(', ');
      const header = usingSelection
        ? `${blocked.length} of your ${candidateIds.length} selected record(s)`
        : `${blocked.length} of the ${candidateIds.length} record(s) in ${config.label}`;
      const message =
        `${header} can't be deleted -- they still have linked records: ${breakdown}. ` +
        `Delete those linked records first (from their own tab here in Search), then come back and delete ${usingSelection ? 'these' : 'the rest'}.` +
        (deletable.length > 0 ? `\n\nThe other ${deletable.length} have no linked records and can be deleted now.` : '');

      const buttons = [{ text: 'Cancel', style: 'cancel' }];
      if (deletable.length > 0) {
        buttons.push({
          text: `Delete the ${deletable.length} that are clear`,
          style: 'destructive',
          onPress: () => doDelete(deletable),
        });
      }
      Alert.alert('Some records have linked data', message, buttons);
      return;
    }

    // Nothing blocked -- same confirmation as before.
    if (usingSelection) {
      Alert.alert(
        'Delete selected records',
        `Delete ${deletable.length} selected record(s) from ${config.label}? This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: `Delete ${deletable.length}`, style: 'destructive', onPress: () => doDelete(deletable) },
        ]
      );
    } else {
      Alert.alert(
        'Delete ALL records',
        `No records are selected, so this deletes every record in ${config.label} -- all ${deletable.length} of them, not just what your current search/filter is showing. This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: `Delete all ${deletable.length}`, style: 'destructive', onPress: () => doDelete(deletable) },
        ]
      );
    }
  }

  async function handleExportPress() {
    const ids = selectedIds.size > 0 ? [...selectedIds] : null;
    setBusy(true);
    try {
      const path = ids
        ? `/api/export/table/${config.dbKey}?ids=${encodeURIComponent(ids.join(','))}`
        : `/api/export/table/${config.dbKey}`;
      const { filename, base64 } = await apiGet(path);
      const fileUri = FileSystem.documentDirectory + filename;
      await FileSystem.writeAsStringAsync(fileUri, base64, { encoding: FileSystem.EncodingType.Base64 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          dialogTitle: filename,
        });
      } else {
        Alert.alert('Export ready', `Saved to ${fileUri}`);
      }
    } catch (e) {
      Alert.alert('Export failed', e.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: spacing.sm }}>Search</Text>

      {/* Small chips that wrap onto a second line, so no sideways scrolling. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.sm }}>
        {TABLE_CONFIGS.map((c) => {
          const active = c.key === activeKey;
          return (
            <TouchableOpacity
              key={c.key}
              onPress={() => switchTable(c.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={{
                height: 28,
                justifyContent: 'center',
                paddingHorizontal: 8,
                marginRight: spacing.xs,
                marginBottom: spacing.xs,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: active ? colors.primary : colors.border,
                backgroundColor: active ? colors.primary : colors.chipBg,
              }}
            >
              <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '600', color: active ? '#fff' : colors.text }}>
                {c.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Field compact label="Search" value={query} onChangeText={setQuery} placeholder={`Search ${config.label}...`} />

      {config.dateField && (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <DateField compact label="From" value={fromDate} onChange={setFromDate} />
          </View>
          <View style={{ flex: 1 }}>
            <DateField compact label="To" value={toDate} onChange={setToDate} />
          </View>
        </View>
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm }}>
        <Text style={{ color: colors.textMuted, fontSize: 12, flex: 1 }}>
          Showing {filtered.length} of {allRows.length} total {'\u00b7'} {selectedIds.size} selected
        </Text>
        <TouchableOpacity onPress={selectedIds.size > 0 ? clearSelection : selectAllShown}>
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
            {selectedIds.size > 0 ? 'Clear selection' : 'Select all shown'}
          </Text>
        </TouchableOpacity>
        {[
          { mode: 'table', icon: 'grid-outline', label: 'Table view' },
          { mode: 'list', icon: 'list-outline', label: 'List view' },
        ].map((v) => (
          <TouchableOpacity
            key={v.mode}
            onPress={() => setViewMode(v.mode)}
            accessibilityRole="button"
            accessibilityLabel={v.label}
            accessibilityState={{ selected: viewMode === v.mode }}
            style={{
              marginLeft: spacing.sm,
              width: 30,
              height: 30,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: viewMode === v.mode ? colors.primary : colors.chipBg,
            }}
          >
            <Ionicons name={v.icon} size={17} color={viewMode === v.mode ? '#fff' : colors.text} />
          </TouchableOpacity>
        ))}
      </View>

      {viewMode === 'table' ? (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator style={{ flex: 1 }}>
          <View style={{ width: tableWidth }}>
            {/* Header row: select-all box + column titles */}
            <View style={{ flexDirection: 'row', backgroundColor: colors.chipBg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border }}>
              <TouchableOpacity
                onPress={selectedIds.size > 0 ? clearSelection : selectAllShown}
                accessibilityRole="button"
                accessibilityLabel={selectedIds.size > 0 ? 'Clear selection' : 'Select all shown'}
                style={{ width: SELECT_COL_WIDTH, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 4,
                    borderWidth: 2,
                    borderColor: selectedIds.size > 0 ? colors.primary : colors.textMuted,
                    backgroundColor: selectedIds.size > 0 ? colors.primary : 'transparent',
                  }}
                />
              </TouchableOpacity>
              {columns.map((col) => (
                <View key={col.label} style={{ width: col.width, paddingVertical: 8, paddingHorizontal: 6, borderLeftWidth: 1, borderLeftColor: colors.border }}>
                  <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                    {col.label}
                  </Text>
                </View>
              ))}
            </View>
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.id}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: spacing.md }}
              ListEmptyComponent={<Text style={{ color: colors.textMuted, padding: spacing.md }}>No matching records.</Text>}
              renderItem={({ item, index }) => {
                const selected = selectedIds.has(item.id);
                return (
                  <View
                    style={{
                      flexDirection: 'row',
                      backgroundColor: selected ? colors.chipBg : index % 2 === 0 ? colors.card : colors.bg,
                      borderBottomWidth: 1,
                      borderBottomColor: colors.border,
                    }}
                  >
                    <TouchableOpacity
                      onPress={() => toggleSelect(item.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      style={{ width: SELECT_COL_WIDTH, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <View
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: 4,
                          borderWidth: 2,
                          borderColor: selected ? colors.primary : colors.border,
                          backgroundColor: selected ? colors.primary : 'transparent',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {selected && <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{'\u2713'}</Text>}
                      </View>
                    </TouchableOpacity>
                    {/* Tapping a row opens its full details */}
                    <TouchableOpacity activeOpacity={0.6} onPress={() => setDetailItem(item)} style={{ flexDirection: 'row' }}>
                      {columns.map((col) => {
                        const v = col.get(item, db);
                        return (
                          <View
                            key={col.label}
                            style={{ width: col.width, paddingVertical: 8, paddingHorizontal: 6, borderLeftWidth: 1, borderLeftColor: colors.border, justifyContent: 'center' }}
                          >
                            <Text numberOfLines={2} style={{ fontSize: 12, color: colors.text }}>
                              {v === undefined || v === null || v === '' ? '\u2014' : String(v)}
                            </Text>
                          </View>
                        );
                      })}
                    </TouchableOpacity>
                  </View>
                );
              }}
            />
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: spacing.md }}
          ListEmptyComponent={<Text style={{ color: colors.textMuted, padding: spacing.md }}>No matching records.</Text>}
          renderItem={({ item }) => {
            const selected = selectedIds.has(item.id);
            const expanded = expandedId === item.id;
            return (
              <Card style={{ paddingVertical: spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  <TouchableOpacity onPress={() => toggleSelect(item.id)} style={{ padding: 4, marginRight: spacing.sm }}>
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 5,
                        borderWidth: 2,
                        borderColor: selected ? colors.primary : colors.border,
                        backgroundColor: selected ? colors.primary : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {selected && <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>{'\u2713'}</Text>}
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity style={{ flex: 1 }} onPress={() => setExpandedId(expanded ? null : item.id)}>
                    <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>{config.summary(item, db)}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                      {expanded ? 'Hide details \u25be' : 'Show details \u25b8'}
                    </Text>
                    {expanded && (
                      <View style={{ marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm }}>
                        {Object.entries(item)
                          .filter(([k]) => !HIDDEN_DETAIL_FIELDS.has(k))
                          .map(([k, v]) => (
                            <Text key={k} style={{ color: colors.text, fontSize: 12, marginBottom: 2 }}>
                              <Text style={{ color: colors.textMuted }}>{friendlyKey(k)}: </Text>
                              {renderDetailValue(k, v, db)}
                            </Text>
                          ))}
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              </Card>
            );
          }}
        />
      )}

      <Modal visible={!!detailItem} animationType="slide" transparent onRequestClose={() => setDetailItem(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: spacing.lg, maxHeight: '85%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
              <Text style={{ flex: 1, marginRight: spacing.md, fontSize: 15, fontWeight: '800', color: colors.text }} numberOfLines={2}>
                {detailItem ? config.summary(detailItem, db) : ''}
              </Text>
              <TouchableOpacity onPress={() => setDetailItem(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={{ color: colors.textMuted, fontSize: 15, fontWeight: '700' }}>Close</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {detailItem &&
                Object.entries(detailItem)
                  .filter(([k]) => !HIDDEN_DETAIL_FIELDS.has(k))
                  .map(([k, v]) => (
                    <Text key={k} style={{ color: colors.text, fontSize: 13, marginBottom: 4 }}>
                      <Text style={{ color: colors.textMuted }}>{friendlyKey(k)}: </Text>
                      {renderDetailValue(k, v, db)}
                    </Text>
                  ))}
              <View style={{ height: spacing.lg }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <View style={{ flexDirection: 'row', gap: spacing.md, paddingTop: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <SecondaryButton
            title={busy ? 'Working...' : `Export ${selectedIds.size > 0 ? 'selected' : 'all'}`}
            onPress={handleExportPress}
            disabled={busy}
          />
        </View>
        {canDelete && (
        <View style={{ flex: 1 }}>
          <PrimaryButton
            title={busy ? 'Working...' : `Delete ${selectedIds.size > 0 ? 'selected' : 'all'}`}
            onPress={handleDeletePress}
            disabled={busy}
            style={{ backgroundColor: colors.red }}
          />
        </View>
        )}
      </View>
      {busy && <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.sm }} />}
    </Screen>
  );
}