"use client";
import React, { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Validator } from "../types/validator";
import ValidatorTableRow from "./ValidatorTableRow";
import ValidatorTableHeader from "./ValidatorTableHeader";
import CopyNotification from "./CopyNotification";
import { getMinorVersionGroup, compareVersionsDesc } from "../utils/versionParser";
import { getAsnDisplay, getAsnProviderName } from "../utils/asnLookup";
import { Network, NETWORK_CONFIGS } from "../lib/network";
import { buildFilterQueryString } from "../utils/filterQueryString";
import MobileValidatorRow from "./MobileValidatorRow";
import FilterChipBar from "./FilterChipBar";
import FilterBottomSheet from "./FilterBottomSheet";
import { deriveActiveFilterChips, ActiveFilterChip } from "../utils/activeFilterChips";

export default function ValidatorTable({
  initialData,
  unstakedVersionCounts = {},
  network,
}: {
  initialData: Validator[];
  unstakedVersionCounts?: Record<string, number>;
  network: Network;
}) {
  const searchParams = useSearchParams();
  const [validators] = useState<Validator[]>(initialData);
  const [sortCfg, setSortCfg] = useState<{ key: keyof Validator; dir: "asc" | "desc" }>({
    key: "activatedStake",
    dir: "desc",
  });
  const [selectedVersions, setSelectedVersions] = useState<Set<string>>(new Set());
  const [sfdpFilter, setSfdpFilter] = useState("all");
  const [showVersionFilter, setShowVersionFilter] = useState(false);
  const [showUnstaked, setShowUnstaked] = useState(false);
  const [showInfrastructure, setShowInfrastructure] = useState(false);
  const [showInfrastructureFilter, setShowInfrastructureFilter] = useState(false);
  const [selectedClients, setSelectedClients] = useState<Set<string>>(new Set());
  const [selectedAsns, setSelectedAsns] = useState<Set<string>>(new Set());
  const [selectedDataCenters, setSelectedDataCenters] = useState<Set<string>>(new Set());
  const [selectedFeatureSets, setSelectedFeatureSets] = useState<Set<string>>(new Set());
  const [copyNotification, setCopyNotification] = useState<{
    message: string;
    isVisible: boolean;
    isError: boolean;
  }>({ message: "", isVisible: false, isError: false });

  const [sheetOpen, setSheetOpen] = useState(false);

  const networkConfig = NETWORK_CONFIGS[network];
  const hasSfdp = networkConfig.sfdpKeyField !== null;
  const hasInfrastructure = networkConfig.validatorsAppUrl !== null;

  const handleCopySuccess = (message: string) => {
    setCopyNotification({ message, isVisible: true, isError: false });
  };

  const handleCopyError = (message: string) => {
    setCopyNotification({ message, isVisible: true, isError: true });
  };

  const hideCopyNotification = () => {
    setCopyNotification(prev => ({ ...prev, isVisible: false }));
  };

  // Initialize filters from URL parameters
  useEffect(() => {
    const versions = searchParams.get('versions');
    const sfdp = searchParams.get('sfdp');
    const sort = searchParams.get('sort');
    const sortDir = searchParams.get('sortDir');
    const clients = searchParams.get('clients');
    const asns = searchParams.get('asns');
    const datacenters = searchParams.get('datacenters');
    const unstaked = searchParams.get('unstaked');
    const featureSets = searchParams.get('featuresets');

    if (versions) {
      setSelectedVersions(new Set(versions.split(',')));
      // Show version filter if versions are selected in URL
      setShowVersionFilter(true);
    }
    if (sfdp) {
      setSfdpFilter(sfdp);
    }
    if (sort && sortDir) {
      setSortCfg({ key: sort as keyof Validator, dir: sortDir as "asc" | "desc" });
    }
    if (clients) {
      setSelectedClients(new Set(clients.split(',')));
      setShowInfrastructureFilter(true);
    }
    if (asns) {
      setSelectedAsns(new Set(asns.split(',')));
      setShowInfrastructureFilter(true);
    }
    if (datacenters) {
      setSelectedDataCenters(new Set(decodeURIComponent(datacenters).split(',')));
      setShowInfrastructureFilter(true);
    }
    if (featureSets) {
      setSelectedFeatureSets(new Set(featureSets.split(',')));
      setShowInfrastructureFilter(true);
    }
    if (unstaked === '1') {
      setShowUnstaked(true);
      setShowVersionFilter(true);
    }
  }, [searchParams]);

  // Update URL when filters change
  useEffect(() => {
    const queryString = buildFilterQueryString(
      {
        selectedVersions,
        sfdpFilter,
        sortKey: sortCfg.key,
        sortDir: sortCfg.dir,
        selectedClients,
        selectedAsns,
        selectedDataCenters,
        selectedFeatureSets,
        showUnstaked,
      },
      network
    );
    const newUrl = queryString ? `?${queryString}` : window.location.pathname;

    // Update URL without causing a page reload
    window.history.replaceState({}, '', newUrl);
  }, [selectedVersions, sfdpFilter, sortCfg, selectedClients, selectedAsns, selectedDataCenters, selectedFeatureSets, showUnstaked, network]);

  // Get unique versions with their stake percentages, including groups
  const versionStats = useMemo(() => {
    const versionMap = new Map<string, number>();
    const groupMap = new Map<string, Set<string>>(); // group -> set of versions
    const totalStake = validators.reduce((sum, v) => sum + Number(v.activatedStake || 0), 0);

    // Build version stake map and group membership
    validators.forEach((v) => {
      const version = v.version || "unknown";
      const stake = Number(v.activatedStake || 0);

      versionMap.set(version, (versionMap.get(version) || 0) + stake);

      // Add to group
      const group = getMinorVersionGroup(version);
      if (!groupMap.has(group)) {
        groupMap.set(group, new Set());
      }
      groupMap.get(group)!.add(version);
    });

    // Build group data with individual versions
    const groups = Array.from(groupMap.entries()).map(([group, versions]) => {
      const stake = Array.from(versions).reduce((sum, v) => sum + (versionMap.get(v) || 0), 0);

      // Build individual version stats for this group
      const individualVersions = Array.from(versions).map(version => ({
        version,
        stakePercentage: totalStake ? ((versionMap.get(version)! / totalStake) * 100).toFixed(2) : "0.00",
        stake: versionMap.get(version)!
      })).sort((a, b) => compareVersionsDesc(a.version, b.version));

      return {
        groupName: group,
        stakePercentage: totalStake ? ((stake / totalStake) * 100).toFixed(2) : "0.00",
        stake,
        versionCount: versions.size,
        versionsInGroup: versions,
        individualVersions
      };
    });

    // Sort groups by version
    const sortedGroups = groups.sort((a, b) => compareVersionsDesc(a.groupName, b.groupName));

    return { groups: sortedGroups };
  }, [validators]);

  // Version stats for unstaked gossip nodes (counts, not stake)
  const unstakedVersionStats = useMemo(() => {
    const groupMap = new Map<string, Map<string, number>>(); // group -> version -> count
    let totalNodes = 0;

    Object.entries(unstakedVersionCounts).forEach(([version, count]) => {
      totalNodes += count;
      const group = getMinorVersionGroup(version);
      if (!groupMap.has(group)) {
        groupMap.set(group, new Map());
      }
      groupMap.get(group)!.set(version, count);
    });

    const groups = Array.from(groupMap.entries())
      .map(([groupName, versions]) => {
        const nodeCount = Array.from(versions.values()).reduce((sum, c) => sum + c, 0);
        const individualVersions = Array.from(versions.entries())
          .map(([version, count]) => ({ version, count }))
          .sort((a, b) => compareVersionsDesc(a.version, b.version));
        return {
          groupName,
          nodeCount,
          versionCount: versions.size,
          individualVersions,
        };
      })
      .sort((a, b) => compareVersionsDesc(a.groupName, b.groupName));

    return { groups, totalNodes };
  }, [unstakedVersionCounts]);

  // Get unique SFDP states for the dropdown
  const sfdpStates = useMemo(() => {
    const states = new Set<string>();
    validators.forEach((v) => {
      if (v.sfdp && v.sfdpState) {
        states.add(v.sfdpState);
      }
    });
    return Array.from(states).sort();
  }, [validators]);

  const filtered = useMemo(() => {
    let filteredValidators = validators;

    // Apply SFDP filter
    if (sfdpFilter !== "all") {
      if (sfdpFilter === "sfdp") {
        filteredValidators = filteredValidators.filter((v) => v.sfdp);
      } else if (sfdpFilter === "non-sfdp") {
        filteredValidators = filteredValidators.filter((v) => !v.sfdp);
      } else {
        filteredValidators = filteredValidators.filter((v) => v.sfdpState === sfdpFilter);
      }
    }

    // Apply version filter
    if (selectedVersions.size > 0) {
      filteredValidators = filteredValidators.filter((v) =>
        selectedVersions.has(v.version || "unknown")
      );
    }

    // Apply infrastructure filters
    if (selectedClients.size > 0) {
      filteredValidators = filteredValidators.filter((v) =>
        selectedClients.has(v.softwareClient || "Unknown")
      );
    }
    if (selectedAsns.size > 0) {
      filteredValidators = filteredValidators.filter((v) =>
        selectedAsns.has(v.autonomousSystemNumber?.toString() || "Unknown")
      );
    }
    if (selectedDataCenters.size > 0) {
      filteredValidators = filteredValidators.filter((v) =>
        selectedDataCenters.has(v.dataCenterKey || "Unknown")
      );
    }
    if (selectedFeatureSets.size > 0) {
      filteredValidators = filteredValidators.filter((v) =>
        selectedFeatureSets.has(v.featureSet?.toString() ?? "Unknown")
      );
    }

    return filteredValidators;
  }, [validators, selectedVersions, sfdpFilter, selectedClients, selectedAsns, selectedDataCenters, selectedFeatureSets]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => {
      const av = a[sortCfg.key] ?? "";
      const bv = b[sortCfg.key] ?? "";
      if (av < bv) return sortCfg.dir === "asc" ? -1 : 1;
      if (av > bv) return sortCfg.dir === "asc" ? 1 : -1;
      return 0;
    });
    return list;
  }, [filtered, sortCfg]);

  // Mobile list is always stake-descending, independent of sortCfg (no sorting UI on mobile).
  const mobileSorted = useMemo(
    () => [...filtered].sort((a, b) => Number(b.activatedStake) - Number(a.activatedStake)),
    [filtered]
  );

  const totalStake = validators.reduce((sum, v) => sum + Number(v.activatedStake || 0), 0);
  const filteredStake = filtered.reduce((sum, v) => sum + Number(v.activatedStake || 0), 0);
  const pct = totalStake ? ((filteredStake / totalStake) * 100).toFixed(2) : "0.00";

  // Calculate total SFDP stake
  const totalSfdpStake = useMemo(() => {
    const approvedSfdpValidators = validators.filter((v) => v.sfdp && v.sfdpState === "Approved");
    return approvedSfdpValidators.reduce((sum, v) => sum + Number(v.activatedStake || 0), 0);
  }, [validators]);

  const sfdpStakePercentage = totalStake ? ((totalSfdpStake / totalStake) * 100).toFixed(2) : "0.00";

  // Calculate infrastructure statistics
  const infrastructureStats = useMemo(() => {
    const clientMap = new Map<string, number>();
    const asnMap = new Map<string, number>();
    const dataCenterMap = new Map<string, number>();
    const featureSetMap = new Map<string, number>();
    const featureSetVersions = new Map<string, Map<string, number>>(); // featureSet -> version -> stake
    const totalStake = validators.reduce((sum, v) => sum + Number(v.activatedStake || 0), 0);

    validators.forEach((v) => {
      const stake = Number(v.activatedStake || 0);

      // Software client stats
      const client = v.softwareClient || "Unknown";
      clientMap.set(client, (clientMap.get(client) || 0) + stake);

      // ASN stats
      const asn = v.autonomousSystemNumber?.toString() || "Unknown";
      asnMap.set(asn, (asnMap.get(asn) || 0) + stake);

      // Data center stats
      const dataCenter = v.dataCenterKey || "Unknown";
      dataCenterMap.set(dataCenter, (dataCenterMap.get(dataCenter) || 0) + stake);

      // Feature set stats, plus which versions run each feature set
      const featureSet = v.featureSet?.toString() ?? "Unknown";
      featureSetMap.set(featureSet, (featureSetMap.get(featureSet) || 0) + stake);
      if (!featureSetVersions.has(featureSet)) featureSetVersions.set(featureSet, new Map());
      const versions = featureSetVersions.get(featureSet)!;
      const version = v.version || "unknown";
      versions.set(version, (versions.get(version) || 0) + stake);
    });

    // e.g. "4.4.2, 4.4.1 +2": the feature set's versions, highest stake first
    const describeVersions = (featureSet: string) => {
      if (featureSet === "Unknown") return "not in gossip";
      const versions = Array.from(featureSetVersions.get(featureSet)?.entries() ?? [])
        .sort((a, b) => b[1] - a[1])
        .map(([version]) => version);
      const shown = versions.slice(0, 2).join(", ");
      return versions.length > 2 ? `${shown} +${versions.length - 2}` : shown;
    };

    const toStatsArray = (map: Map<string, number>) =>
      Array.from(map.entries())
        .map(([key, stake]) => ({
          key,
          stakePercentage: totalStake ? ((stake / totalStake) * 100).toFixed(2) : "0.00",
          stake,
        }))
        .sort((a, b) => b.stake - a.stake);

    return {
      clients: toStatsArray(clientMap),
      asns: toStatsArray(asnMap),
      dataCenters: toStatsArray(dataCenterMap),
      featureSets: toStatsArray(featureSetMap).map((item) => ({
        ...item,
        detail: describeVersions(item.key),
      })),
    };
  }, [validators]);

  const toggleSort = (key: keyof Validator) => {
    setSortCfg((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }
    );
  };

  const toggleVersion = (version: string) => {
    setSelectedVersions((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(version)) {
        newSet.delete(version);
      } else {
        newSet.add(version);
      }
      return newSet;
    });
  };

  const toggleGroup = (group: string, versionsInGroup: Set<string>) => {
    setSelectedVersions((prev) => {
      const newSet = new Set(prev);
      // Check if all versions in group are selected
      const allSelected = Array.from(versionsInGroup).every(v => newSet.has(v));

      if (allSelected) {
        // Deselect all versions in group
        versionsInGroup.forEach(v => newSet.delete(v));
      } else {
        // Select all versions in group
        versionsInGroup.forEach(v => newSet.add(v));
      }
      return newSet;
    });
  };

  const isGroupSelected = (versionsInGroup: Set<string>) => {
    return Array.from(versionsInGroup).every(v => selectedVersions.has(v));
  };

  const isGroupPartiallySelected = (versionsInGroup: Set<string>) => {
    const selectedCount = Array.from(versionsInGroup).filter(v => selectedVersions.has(v)).length;
    return selectedCount > 0 && selectedCount < versionsInGroup.size;
  };

  const toggleClient = (client: string) => {
    setSelectedClients((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(client)) {
        newSet.delete(client);
      } else {
        newSet.add(client);
      }
      return newSet;
    });
  };

  const toggleAsn = (asn: string) => {
    setSelectedAsns((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(asn)) {
        newSet.delete(asn);
      } else {
        newSet.add(asn);
      }
      return newSet;
    });
  };

  const toggleDataCenter = (dataCenter: string) => {
    setSelectedDataCenters((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(dataCenter)) {
        newSet.delete(dataCenter);
      } else {
        newSet.add(dataCenter);
      }
      return newSet;
    });
  };

  const toggleFeatureSet = (featureSet: string) => {
    setSelectedFeatureSets((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(featureSet)) {
        newSet.delete(featureSet);
      } else {
        newSet.add(featureSet);
      }
      return newSet;
    });
  };

  const toggleUnstaked = () => {
    setShowUnstaked((prev) => {
      const next = !prev;
      if (next) {
        setShowVersionFilter(true);
      }
      return next;
    });
  };

  const removeVersionGroup = (group: string) => {
    const groupStat = versionStats.groups.find((g) => g.groupName === group);
    if (!groupStat) return;
    setSelectedVersions((prev) => {
      const newSet = new Set(prev);
      groupStat.versionsInGroup.forEach((v) => newSet.delete(v));
      return newSet;
    });
  };

  const activeFilterChips = useMemo(
    () =>
      deriveActiveFilterChips({
        versionGroups: versionStats.groups,
        selectedVersions,
        selectedClients,
        selectedAsns,
        selectedDataCenters,
        selectedFeatureSets,
        sfdpFilter,
        showUnstaked,
        getAsnLabel: (asn) => (asn === "Unknown" ? "Unknown" : getAsnDisplay(Number(asn))),
      }),
    [versionStats.groups, selectedVersions, selectedClients, selectedAsns, selectedDataCenters, selectedFeatureSets, sfdpFilter, showUnstaked]
  );

  const handleRemoveChip = (chip: ActiveFilterChip) => {
    switch (chip.type) {
      case "versionGroup":
        removeVersionGroup(chip.key);
        break;
      case "client":
        toggleClient(chip.key);
        break;
      case "asn":
        toggleAsn(chip.key);
        break;
      case "dataCenter":
        toggleDataCenter(chip.key);
        break;
      case "featureSet":
        toggleFeatureSet(chip.key);
        break;
      case "sfdp":
        setSfdpFilter("all");
        break;
      case "unstaked":
        toggleUnstaked();
        break;
    }
  };

  const clearAllFilters = () => {
    setSelectedVersions(new Set());
    setSfdpFilter("all");
    setShowVersionFilter(false);
    setShowUnstaked(false);
    setSelectedClients(new Set());
    setSelectedAsns(new Set());
    setSelectedDataCenters(new Set());
    setSelectedFeatureSets(new Set());
    setShowInfrastructureFilter(false);
    // Clear URL parameters
    const base = network !== "mainnet" ? `?network=${network}` : window.location.pathname;
    window.history.replaceState({}, '', base);
  };

  // CSV Export Helper Functions
  const escapeCsvValue = (value: string | number): string => {
    const str = String(value);
    // If contains comma, quote, or newline, wrap in quotes and escape internal quotes
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const downloadCSV = (csvContent: string, filename: string) => {
    const BOM = '\uFEFF'; // UTF-8 BOM for Excel
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportToCSV = () => {
    // Check for empty results
    if (sorted.length === 0) {
      handleCopyError("No validators to export. Adjust your filters.");
      return;
    }

    // Define base columns
    const baseColumns = [
      { header: "Name", getValue: (v: Validator) => escapeCsvValue(v.name) },
      { header: "Identity", getValue: (v: Validator) => escapeCsvValue(v.identityPubkey) },
      { header: "Vote Account", getValue: (v: Validator) => escapeCsvValue(v.voteAccountPubkey) },
      { header: "Stake (SOL)", getValue: (v: Validator) => (Number(v.activatedStake) / 1e9).toFixed(2) },
      { header: "Stake (%)", getValue: (v: Validator) => ((Number(v.activatedStake) / totalStake) * 100).toFixed(2) },
      { header: "Version", getValue: (v: Validator) => escapeCsvValue(v.version) },
      { header: "SFDP State", getValue: (v: Validator) => escapeCsvValue(v.sfdpState || "N/A") },
      { header: "Is Active", getValue: (v: Validator) => v.delinquent ? "Delinquent" : "Active" }
    ];

    // Define infrastructure columns
    const infraColumns = [
      ...(hasInfrastructure
        ? [
            { header: "Software Client", getValue: (v: Validator) => escapeCsvValue(v.softwareClient || "Unknown") },
            { header: "ASN Provider", getValue: (v: Validator) => escapeCsvValue(getAsnProviderName(v.autonomousSystemNumber)) },
            { header: "ASN Number", getValue: (v: Validator) => escapeCsvValue(v.autonomousSystemNumber?.toString() || "Unknown") },
            { header: "Data Center", getValue: (v: Validator) => escapeCsvValue(v.dataCenterKey || "Unknown") },
          ]
        : []),
      { header: "Feature Set", getValue: (v: Validator) => escapeCsvValue(v.featureSet?.toString() ?? "Unknown") },
    ];

    // Combine columns based on visibility
    const columns = showInfrastructure ? [...baseColumns, ...infraColumns] : baseColumns;

    // Build CSV header
    const headers = columns.map(col => col.header).join(',');

    // Build CSV rows
    const rows = sorted.map(validator =>
      columns.map(col => col.getValue(validator)).join(',')
    ).join('\n');

    // Combine header and rows
    const csvContent = `${headers}\n${rows}`;

    // Generate filename with timestamp
    const now = new Date();
    const timestamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    const filename = `validators-${timestamp}.csv`;

    // Download CSV
    downloadCSV(csvContent, filename);

    // Show success notification
    handleCopySuccess(`Exported ${sorted.length.toLocaleString()} validators to ${filename}`);
  };

  return (
    <div className="bg-white p-4 rounded-2xl shadow text-gray-900">
      <div className="hidden md:flex flex-wrap items-center gap-4 mb-4">
        <button
          onClick={clearAllFilters}
          className="px-3 py-1 text-xs bg-blue-500 hover:bg-blue-600 text-white rounded transition-colors"
        >
          Clear All Filters
        </button>
        <div className="flex items-center gap-2 text-sm text-gray-900">
          <button
            onClick={() => setShowVersionFilter(!showVersionFilter)}
            className="px-3 py-1 text-xs bg-gray-200 hover:bg-gray-300 text-gray-900 rounded transition-colors flex items-center gap-1"
          >
            <span>Version Filter</span>
            <span className={`transition-transform duration-200 ${showVersionFilter ? 'rotate-180' : ''}`}>
              ▼
            </span>
          </button>
          <button
            onClick={toggleUnstaked}
            className="px-3 py-1 text-xs bg-gray-200 hover:bg-gray-300 text-gray-900 rounded transition-colors"
          >
            Unstaked Nodes {showUnstaked ? '✓' : ''}
          </button>
          <button
            onClick={() => setShowInfrastructure(!showInfrastructure)}
            className="px-3 py-1 text-xs bg-gray-200 hover:bg-gray-300 text-gray-900 rounded transition-colors"
          >
            Infrastructure Columns {showInfrastructure ? '✓' : ''}
          </button>
          <button
            onClick={() => setShowInfrastructureFilter(!showInfrastructureFilter)}
            className="px-3 py-1 text-xs bg-gray-200 hover:bg-gray-300 text-gray-900 rounded transition-colors flex items-center gap-1"
          >
            <span>Infrastructure Filters</span>
            <span className={`transition-transform duration-200 ${showInfrastructureFilter ? 'rotate-180' : ''}`}>
              ▼
            </span>
          </button>
        </div>
        {hasSfdp && (
          <label className="flex items-center gap-2 text-sm text-gray-900">
            SFDP Filter:
            <select
              className="border rounded px-2 py-1 text-sm bg-white text-gray-900"
              value={sfdpFilter}
              onChange={(e) => setSfdpFilter(e.target.value)}
            >
              <option value="all">All Validators</option>
              <option value="sfdp">SFDP Participants</option>
              <option value="non-sfdp">Non-SFDP</option>
              {sfdpStates.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="text-sm text-gray-700">
          Matching stake: <strong>{pct}%</strong>
          {sfdpFilter !== "all" && (
            <span className="ml-4">
              | Total SFDP stake: <strong>{sfdpStakePercentage}%</strong>
            </span>
          )}
        </div>
        <button
          onClick={handleExportToCSV}
          className="px-3 py-1 text-xs bg-green-500 hover:bg-green-600 text-white rounded transition-colors ml-auto"
        >
          Export to CSV
        </button>
      </div>

      <FilterChipBar
        activeChips={activeFilterChips}
        onRemoveChip={handleRemoveChip}
        onOpenSheet={() => setSheetOpen(true)}
        matchingStakePercentage={pct}
        matchingCount={sorted.length}
        sfdpStakePercentage={sfdpStakePercentage}
        showSfdpStake={sfdpFilter !== "all"}
      />

      <FilterBottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        versionGroups={versionStats.groups}
        selectedVersions={selectedVersions}
        onToggleVersion={toggleVersion}
        onToggleGroup={toggleGroup}
        isGroupSelected={isGroupSelected}
        isGroupPartiallySelected={isGroupPartiallySelected}
        showUnstaked={showUnstaked}
        onToggleUnstaked={toggleUnstaked}
        unstakedGroups={unstakedVersionStats.groups}
        unstakedTotalNodes={unstakedVersionStats.totalNodes}
        hasInfrastructure={hasInfrastructure}
        clientStats={infrastructureStats.clients}
        selectedClients={selectedClients}
        onToggleClient={toggleClient}
        asnStats={infrastructureStats.asns}
        selectedAsns={selectedAsns}
        onToggleAsn={toggleAsn}
        dataCenterStats={infrastructureStats.dataCenters}
        selectedDataCenters={selectedDataCenters}
        onToggleDataCenter={toggleDataCenter}
        featureSetStats={infrastructureStats.featureSets}
        selectedFeatureSets={selectedFeatureSets}
        onToggleFeatureSet={toggleFeatureSet}
        hasSfdp={hasSfdp}
        sfdpStates={sfdpStates}
        sfdpFilter={sfdpFilter}
        onSfdpFilterChange={setSfdpFilter}
        onClearAll={clearAllFilters}
        onExportCsv={handleExportToCSV}
      />

      {showVersionFilter && !showUnstaked && (
        <div className="hidden md:block bg-gray-50 border rounded-lg p-4 mb-4 transition-all duration-200">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {versionStats.groups.map((group) => {
              const isSelected = isGroupSelected(group.versionsInGroup);
              const isPartial = isGroupPartiallySelected(group.versionsInGroup);

              return (
                <div
                  key={group.groupName}
                  className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm"
                >
                  {/* Group header with checkbox */}
                  <label className="flex items-center gap-2 mb-2 pb-2 border-b border-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = isPartial;
                      }}
                      onChange={() => toggleGroup(group.groupName, group.versionsInGroup)}
                      className="rounded"
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-sm text-gray-900">
                        Version {group.groupName}
                      </div>
                      <div className="text-xs text-gray-600">
                        {group.stakePercentage}% stake • {group.versionCount} version{group.versionCount !== 1 ? 's' : ''}
                      </div>
                    </div>
                  </label>

                  {/* Individual versions */}
                  <div className="flex flex-col gap-1 mt-2">
                    {group.individualVersions.map((item) => (
                      <label
                        key={item.version}
                        className="flex items-center gap-2 text-xs text-gray-700 pl-6 cursor-pointer hover:bg-gray-50 py-1 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={selectedVersions.has(item.version)}
                          onChange={() => toggleVersion(item.version)}
                          className="rounded"
                        />
                        <span className="flex-1 whitespace-nowrap">
                          {item.version}
                        </span>
                        <span className="text-gray-500">
                          {item.stakePercentage}%
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showVersionFilter && showUnstaked && (
        <div className="hidden md:block bg-gray-50 border rounded-lg p-4 mb-4 transition-all duration-200">
          <div className="text-sm text-gray-700 mb-3">
            <strong>{unstakedVersionStats.totalNodes.toLocaleString()}</strong> unstaked gossip nodes
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {unstakedVersionStats.groups.map((group) => (
              <div
                key={group.groupName}
                className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm"
              >
                <div className="mb-2 pb-2 border-b border-gray-200">
                  <div className="font-semibold text-sm text-gray-900">
                    Version {group.groupName}
                  </div>
                  <div className="text-xs text-gray-600">
                    {group.nodeCount.toLocaleString()} node{group.nodeCount !== 1 ? 's' : ''} • {group.versionCount} version{group.versionCount !== 1 ? 's' : ''}
                  </div>
                </div>
                <div className="flex flex-col gap-1 mt-2">
                  {group.individualVersions.map((item) => (
                    <div
                      key={item.version}
                      className="flex items-center gap-2 text-xs text-gray-700 py-1"
                    >
                      <span className="flex-1 whitespace-nowrap">{item.version}</span>
                      <span className="text-gray-500">{item.count.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showInfrastructureFilter && (
        <div className="hidden md:block bg-gray-50 border rounded-lg p-4 mb-4 transition-all duration-200">
          <div className={`grid grid-cols-1 gap-4 ${hasInfrastructure ? "md:grid-cols-4" : ""}`}>
            {hasInfrastructure && (
              <>
                {/* Software Client Section */}
                <div>
                  <h3 className="font-semibold text-sm mb-2 text-gray-900">Software Client</h3>
                  <div className="flex flex-col gap-1">
                    {infrastructureStats.clients.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer hover:bg-gray-100 py-1 px-2 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={selectedClients.has(item.key)}
                          onChange={() => toggleClient(item.key)}
                          className="rounded"
                        />
                        <span className="flex-1">{item.key}</span>
                        <span className="text-gray-500">{item.stakePercentage}%</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* ASN Section */}
                <div>
                  <h3 className="font-semibold text-sm mb-2 text-gray-900">ASN</h3>
                  <div className="flex flex-col gap-1">
                    {infrastructureStats.asns.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer hover:bg-gray-100 py-1 px-2 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={selectedAsns.has(item.key)}
                          onChange={() => toggleAsn(item.key)}
                          className="rounded"
                        />
                        <span className="flex-1">
                          {item.key === "Unknown" ? "Unknown" : getAsnDisplay(Number(item.key))}
                        </span>
                        <span className="text-gray-500">{item.stakePercentage}%</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Data Center Section */}
                <div>
                  <h3 className="font-semibold text-sm mb-2 text-gray-900">Data Center</h3>
                  <div className="flex flex-col gap-1 max-h-96 overflow-y-auto">
                    {infrastructureStats.dataCenters.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer hover:bg-gray-100 py-1 px-2 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={selectedDataCenters.has(item.key)}
                          onChange={() => toggleDataCenter(item.key)}
                          className="rounded"
                        />
                        <span className="flex-1 truncate" title={item.key}>{item.key}</span>
                        <span className="text-gray-500">{item.stakePercentage}%</span>
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* Feature Set Section (from gossip; available on every network) */}
            <div>
              <h3 className="font-semibold text-sm mb-2 text-gray-900">Feature Set</h3>
              <div className="flex flex-col gap-1">
                {infrastructureStats.featureSets.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer hover:bg-gray-100 py-1 px-2 rounded"
                  >
                    <input
                      type="checkbox"
                      checked={selectedFeatureSets.has(item.key)}
                      onChange={() => toggleFeatureSet(item.key)}
                      className="rounded"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="font-mono">{item.key}</span>
                      <span className="block text-gray-500 truncate" title={item.detail}>{item.detail}</span>
                    </span>
                    <span className="text-gray-500">{item.stakePercentage}%</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {sorted.length === 0 ? (
        <p className="text-center text-gray-500">No data found. Update <code>data/{networkConfig.validatorsFile}</code> and refresh.</p>
      ) : (
        <>
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm text-gray-900">
              <ValidatorTableHeader
                sortCfg={sortCfg}
                onSort={toggleSort}
                showInfrastructure={showInfrastructure}
                hasInfrastructure={hasInfrastructure}
              />
              <tbody>
                {sorted.map((v) => (
                  <ValidatorTableRow
                    key={v.voteAccountPubkey}
                    validator={v}
                    totalStake={totalStake}
                    onCopySuccess={handleCopySuccess}
                    onCopyError={handleCopyError}
                    showInfrastructure={showInfrastructure}
                    hasInfrastructure={hasInfrastructure}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden">
            {mobileSorted.map((v) => (
              <MobileValidatorRow
                key={v.voteAccountPubkey}
                validator={v}
                totalStake={totalStake}
                hasInfrastructure={hasInfrastructure}
                onCopySuccess={handleCopySuccess}
                onCopyError={handleCopyError}
              />
            ))}
          </div>
        </>
      )}
      <CopyNotification
        message={copyNotification.message}
        isVisible={copyNotification.isVisible}
        isError={copyNotification.isError}
        onHide={hideCopyNotification}
      />
    </div>
  );
}
