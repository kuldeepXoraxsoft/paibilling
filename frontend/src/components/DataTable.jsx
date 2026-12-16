import React, { useState, useMemo } from 'react';
import {
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  Box,
  Flex,
  Text,
  IconButton,
  Button,
  ButtonGroup,
  Badge,
  Tooltip,
  useColorModeValue,
  HStack,
  VStack,
  Spinner,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  MenuGroup,
  MenuDivider,
  Portal,
  SimpleGrid,
} from '@chakra-ui/react';
import {
  FiEdit2,
  FiTrash2,
  FiEye,
  FiInbox,
  FiMoreVertical,
  FiArrowUp,
  FiArrowDown,
  FiX,
  FiList,
  FiGrid,
} from 'react-icons/fi';
import TablePagination from './TablePagination';

/**
 * Column options (all optional except key/header):
 *  - width / minWidth / maxWidth : sizing. Content stays on ONE line by default (table view).
 *  - wrap: true                  : allow this column's content to wrap to multiple lines.
 *  - isNumeric, align, tooltip, render, type ('badge' | 'date' | 'currency' | 'duration' | 'textWithLabel')
 *  - sortable: true              : shows sort options (header menu in table view, Sort menu in card view)
 *  - sortValue: (row) => value   : custom value used for client-side sorting
 *
 * Card view column options:
 *  - cardTitle: true             : this column becomes the card heading (default: first column)
 *  - hideInCard: true            : do not show this column inside the card
 *
 * View switch props:
 *  - showViewToggle (default true) : show the Table / Cards switch
 *  - defaultView ('table' | 'card') : initial view (uncontrolled)
 *  - view / onViewChange            : controlled mode (optional)
 *  - viewStorageKey                 : if given, the chosen view is remembered in localStorage
 *  - cardMinWidth (default '300px') : minimum width of a single card in the grid
 *  - renderCard: (item, helpers) => node : fully custom card body (optional)
 *  - toolbarLeft                    : any node rendered on the left side of the toolbar (optional)
 */
const DataTable = ({
  columns,
  data,
  onEdit,
  onDelete,
  onView,
  rowActions,
  getRowBg,
  actions = true,
  compact = false,
  striped = false,
  height = 'calc(100vh - 400px)',
  serverPagination = false,
  page,
  pageSize: externalPageSize,
  total,
  onPageChange,
  onPageSizeChange,
  isPaginationDisabled = false,
  isLoading = false,
  emptyMessage = 'No results found',
  emptyHint = 'Try adjusting your filters or search',
  serverSorting = false, // true = parent does the sorting
  onSortChange, // (key, direction) => void   direction: 'asc' | 'desc' | null
  showViewToggle = true,
  defaultView = 'table',
  view,
  onViewChange,
  viewStorageKey,
  cardMinWidth = '300px',
  renderCard,
  toolbarLeft,
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSizeLocal, setPageSizeLocal] = useState(10);
  const [sort, setSort] = useState({ key: null, direction: null });

  const [viewLocal, setViewLocal] = useState(() => {
    if (viewStorageKey) {
      try {
        const saved = window.localStorage.getItem(viewStorageKey);
        if (saved === 'table' || saved === 'card') return saved;
      } catch (error) {
        // localStorage not available — ignore and fall back to defaultView
      }
    }
    return defaultView === 'card' ? 'card' : 'table';
  });

  const activeView = view === 'table' || view === 'card' ? view : viewLocal;
  const isCardView = activeView === 'card';

  // ── Tokens ────────────────────────────────────────────────────────────────
  const shellBorder   = useColorModeValue('#E6E8F0', '#232B42');
  const shellShadow   = useColorModeValue(
    '0 1px 2px rgba(15,23,42,0.04), 0 10px 28px -16px rgba(15,23,42,0.12)',
    '0 1px 2px rgba(0,0,0,0.4)',
  );
  const tableBg       = useColorModeValue('#FFFFFF', '#121829');
  const headerBg      = useColorModeValue('#F3F5F9', '#171E33');
  const headerColor   = useColorModeValue('#475569', '#A8B3C7');
  const headerBorder  = useColorModeValue('#E1E5EE', '#2A3350');
  const rowBorder     = useColorModeValue('#EEF0F5', '#1E2640');
  const stripedBg     = useColorModeValue('#FAFBFD', '#0F1526');
  const rowHoverBg    = useColorModeValue('#EEF4FF', '#1A2440');
  const mutedText     = useColorModeValue('#64748B', '#94A3B8');
  const emptyIconBg   = useColorModeValue('#F3F5F9', '#171E33');
  const thumb         = useColorModeValue('#CBD2E0', '#33405F');
  const cardAreaBg    = useColorModeValue('#F7F8FB', '#0D1322');
  const cardHoverBorder = useColorModeValue('#BFD2FF', '#31406B');
  const toolbarBg     = useColorModeValue('#FFFFFF', '#121829');

  const showActionsColumn =
    actions !== false &&
    rowActions !== false &&
    (typeof rowActions === 'function' || onEdit || onDelete || onView);

  const activePage     = serverPagination ? (Number(page)             || 1)  : currentPage;
  const activePageSize = serverPagination ? (Number(externalPageSize) || 10) : pageSizeLocal;
  const totalItems     = serverPagination ? (Number(total)            || 0)  : data.length;
  const totalPages     = Math.max(1, Math.ceil(totalItems / activePageSize));
  const startIndex     = (activePage - 1) * activePageSize;

  // ── View switch ───────────────────────────────────────────────────────────
  const handleViewChange = (nextView) => {
    if (nextView !== 'table' && nextView !== 'card') return;
    setViewLocal(nextView);
    if (viewStorageKey) {
      try {
        window.localStorage.setItem(viewStorageKey, nextView);
      } catch (error) {
        // localStorage not available — ignore
      }
    }
    onViewChange?.(nextView);
  };

  // ── Sorting ───────────────────────────────────────────────────────────────
  const toComparable = (value, column) => {
    if (value == null || value === '' || value === 'N/A') return null;
    if (column.type === 'date') {
      const d = isNaN(value) ? new Date(value) : new Date(parseInt(value));
      return isNaN(d.getTime()) ? null : d.getTime();
    }
    if (typeof value === 'number') return value;
    if (column.isNumeric || column.type === 'currency' || column.type === 'duration') {
      const n = parseFloat(value);
      return isNaN(n) ? null : n;
    }
    return String(value);
  };

  const sortedData = useMemo(() => {
    if (serverSorting || !sort.key || !sort.direction) return data;
    const column = columns.find((c) => c.key === sort.key);
    if (!column) return data;

    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...data].sort((a, b) => {
      const av = toComparable(column.sortValue ? column.sortValue(a) : a[column.key], column);
      const bv = toComparable(column.sortValue ? column.sortValue(b) : b[column.key], column);

      if (av === null && bv === null) return 0;
      if (av === null) return 1; // empty values always last
      if (bv === null) return -1;

      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [data, columns, sort, serverSorting]);

  const handleSort = (key, direction) => {
    setSort({ key, direction });
    if (serverPagination) onPageChange?.(1);
    else setCurrentPage(1);
    onSortChange?.(direction ? key : null, direction);
  };

  // Client side pagination now slices the SORTED data, so sorting works in both views.
  const paginatedData = serverPagination
    ? data
    : sortedData.slice(startIndex, startIndex + activePageSize);

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages) return;
    if (serverPagination) {
      onPageChange?.(newPage);
    } else {
      setCurrentPage(newPage);
    }
  };

  // ── Cell rendering (shared by table + card view) ──────────────────────────
  const renderCell = (item, column, inCard = false) => {
    if (column.render) return column.render(item[column.key], item);

    const raw = item[column.key];

    if (column.type === 'badge') {
      const colorScheme = column.colorMap?.[raw] || 'gray';
      return (
        <Badge colorScheme={colorScheme} variant="subtle" fontSize="11px" px={2} py="2px"
          borderRadius="full" textTransform="none" fontWeight={600}>
          {raw}
        </Badge>
      );
    }

    if (column.type === 'date') {
      const date = !raw || raw === 'N/A'
        ? null
        : (isNaN(raw) ? new Date(raw) : new Date(parseInt(raw)));
      if (!date || isNaN(date.getTime())) {
        return <Text fontSize="sm" color={mutedText}>N/A</Text>;
      }
      return (
        <VStack align={inCard ? 'end' : 'start'} spacing={0}>
          <Text fontSize="sm" fontWeight="medium">{date.toLocaleDateString()}</Text>
          <Text fontSize="xs" color={mutedText}>
            {date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </VStack>
      );
    }

    if (column.type === 'currency') {
      return <Text fontWeight="medium">${parseFloat(raw).toFixed(4)}</Text>;
    }

    if (column.type === 'duration') {
      if (raw < 60) return `${raw}s`;
      return `${Math.floor(raw / 60)}m ${raw % 60}s`;
    }

    if (column.type === 'textWithLabel') {
      // Card view already shows the label on the left, so only the value is rendered there.
      if (inCard) {
        return <Text fontSize="sm" fontWeight="medium">{raw}</Text>;
      }
      return (
        <VStack align="start" spacing={0}>
          <Text fontSize="xs" color={mutedText}>{column.label}</Text>
          <Text fontSize="sm" fontWeight="medium" noOfLines={1}>{raw}</Text>
        </VStack>
      );
    }

    if (inCard) {
      return (
        <Text fontSize="sm" wordBreak="break-word">
          {raw}
        </Text>
      );
    }

    return (
      <Text fontSize="sm" noOfLines={column.wrap ? undefined : 1} title={raw != null ? String(raw) : undefined}>
        {raw}
      </Text>
    );
  };

  const getColumnWidth = (column) =>
    column.width || column.maxWidth || column.minWidth || undefined;

  const colSpan = columns.length + (showActionsColumn ? 1 : 0);

  // ── Shared action buttons (table + card view) ─────────────────────────────
  const renderActionButtons = (item) => (
    <HStack justify="center" spacing={0.5}>
      {typeof rowActions === 'function' && rowActions(item)}

      {onView && (
        <Tooltip label="View" hasArrow borderRadius="6px">
          <IconButton size="sm" variant="ghost" borderRadius="8px"
            icon={<FiEye />} onClick={() => onView(item)} aria-label="View" />
        </Tooltip>
      )}
      {onEdit && (
        <Tooltip label="Edit" hasArrow borderRadius="6px">
          <IconButton size="sm" variant="ghost" borderRadius="8px" colorScheme="blue"
            icon={<FiEdit2 />} onClick={() => onEdit(item)} aria-label="Edit" />
        </Tooltip>
      )}
      {onDelete && (
        <Tooltip label="Delete" hasArrow borderRadius="6px">
          <IconButton size="sm" variant="ghost" borderRadius="8px" colorScheme="red"
            icon={<FiTrash2 />} onClick={() => onDelete(item)} aria-label="Delete" />
        </Tooltip>
      )}
    </HStack>
  );

  // ── Shared loading / empty states ─────────────────────────────────────────
  const loadingState = (
    <Flex
      justify="center" align="center" direction="column" gap={3}
      minH="260px" position="sticky" left={0} right={0}
    >
      <Spinner size="lg" color="blue.500" thickness="3px" speed="0.7s" />
      <Text color={mutedText} fontSize="sm" fontWeight="medium">Loading data…</Text>
    </Flex>
  );

  const emptyState = (
    <Flex
      justify="center" align="center" direction="column" gap={3}
      minH="260px" position="sticky" left={0} right={0}
    >
      <Flex boxSize="52px" borderRadius="full" bg={emptyIconBg} color={mutedText}
        align="center" justify="center">
        <FiInbox size={22} />
      </Flex>
      <Box textAlign="center" maxW="360px" whiteSpace="normal">
        <Text fontWeight={600} fontSize="sm">{emptyMessage}</Text>
        {emptyHint && <Text color={mutedText} fontSize="xs" mt={1}>{emptyHint}</Text>}
      </Box>
    </Flex>
  );

  // ── Card view helpers ─────────────────────────────────────────────────────
  const titleColumn = columns.find((c) => c.cardTitle) || columns[0];
  const cardColumns = columns.filter((c) => c !== titleColumn && !c.hideInCard);
  const sortableColumns = columns.filter((c) => c.sortable);

  const renderDefaultCard = (item) => (
    <>
      <Flex align="flex-start" justify="space-between" gap={3} mb={cardColumns.length ? 3 : 0}>
        <Box minW={0} flex="1">
          {titleColumn && (
            <Box fontWeight={600} fontSize="sm" wordBreak="break-word">
              {renderCell(item, titleColumn, true)}
            </Box>
          )}
        </Box>
      </Flex>

      {cardColumns.length > 0 && (
        <VStack align="stretch" spacing={0}>
          {cardColumns.map((column) => (
            <Flex
              key={column.key}
              align="center"
              justify="space-between"
              gap={4}
              py={2}
              borderTop="1px solid"
              borderColor={rowBorder}
            >
              <Text fontSize="xs" color={mutedText} fontWeight={500} flexShrink={0}>
                {column.header}
              </Text>
              <Box textAlign="right" minW={0}>
                {renderCell(item, column, true)}
              </Box>
            </Flex>
          ))}
        </VStack>
      )}

      {showActionsColumn && (
        <Flex
          justify="flex-end"
          mt={2}
          pt={2}
          borderTop="1px solid"
          borderColor={rowBorder}
        >
          {renderActionButtons(item)}
        </Flex>
      )}
    </>
  );

  const showToolbar = showViewToggle || !!toolbarLeft || (isCardView && sortableColumns.length > 0);

  return (
    <Box
      className="app-table-shell"
      border="1px solid"
      borderRadius="16px"
      borderColor={shellBorder}
      bg={tableBg}
      width="100%"
      boxShadow={shellShadow}
      overflow="hidden"
    >
      {showToolbar && (
        <Flex
          className="app-table-toolbar"
          align="center"
          justify="space-between"
          gap={3}
          wrap="wrap"
          px={4}
          py={2.5}
          bg={toolbarBg}
          borderBottom="1px solid"
          borderColor={headerBorder}
        >
          <Box>{toolbarLeft}</Box>

          <HStack spacing={2}>
            {/* Sort menu — card view has no column headers, so sorting lives here */}
            {isCardView && sortableColumns.length > 0 && (
              <Menu isLazy placement="bottom-end">
                <MenuButton
                  as={Button}
                  size="sm"
                  variant="outline"
                  borderRadius="8px"
                  leftIcon={
                    sort.direction === 'desc' ? <FiArrowDown /> : <FiArrowUp />
                  }
                >
                  {sort.key && sort.direction
                    ? `Sort: ${columns.find((c) => c.key === sort.key)?.header || ''}`
                    : 'Sort'}
                </MenuButton>
                <Portal>
                  <MenuList minW="200px" fontSize="sm" zIndex={20} maxH="360px" overflowY="auto">
                    {sortableColumns.map((column, index) => (
                      <React.Fragment key={column.key}>
                        {index > 0 && <MenuDivider />}
                        <MenuGroup title={column.header}>
                          <MenuItem
                            icon={<FiArrowUp />}
                            color="green.500"
                            onClick={() => handleSort(column.key, 'asc')}
                            fontWeight={sort.key === column.key && sort.direction === 'asc' ? 600 : 400}
                          >
                            Ascending
                          </MenuItem>
                          <MenuItem
                            icon={<FiArrowDown />}
                            color="red.500"
                            onClick={() => handleSort(column.key, 'desc')}
                            fontWeight={sort.key === column.key && sort.direction === 'desc' ? 600 : 400}
                          >
                            Descending
                          </MenuItem>
                        </MenuGroup>
                      </React.Fragment>
                    ))}
                    {sort.key && sort.direction && (
                      <>
                        <MenuDivider />
                        <MenuItem color="gray.700" icon={<FiX />} onClick={() => handleSort(null, null)}>
                          Clear Sort
                        </MenuItem>
                      </>
                    )}
                  </MenuList>
                </Portal>
              </Menu>
            )}

            {/* Table / Card switch */}
            {showViewToggle && (
              <ButtonGroup size="sm" isAttached variant="outline" borderRadius="8px">
                <Tooltip label="Table view" hasArrow borderRadius="6px">
                  <Button
                    leftIcon={<FiList />}
                    onClick={() => handleViewChange('table')}
                    colorScheme={!isCardView ? 'blue' : 'gray'}
                    variant={!isCardView ? 'solid' : 'outline'}
                    aria-pressed={!isCardView}
                    aria-label="Table view"
                  >
                    Table
                  </Button>
                </Tooltip>
                <Tooltip label="Card view" hasArrow borderRadius="6px">
                  <Button
                    leftIcon={<FiGrid />}
                    onClick={() => handleViewChange('card')}
                    colorScheme={isCardView ? 'blue' : 'gray'}
                    variant={isCardView ? 'solid' : 'outline'}
                    aria-pressed={isCardView}
                    aria-label="Card view"
                  >
                    Cards
                  </Button>
                </Tooltip>
              </ButtonGroup>
            )}
          </HStack>
        </Flex>
      )}

      {isCardView ? (
        <Box
          className="app-card-view"
          overflowY="auto"
          overflowX="hidden"
          height={height}
          position="relative"
          bg={cardAreaBg}
          p={4}
          sx={{
            '&::-webkit-scrollbar': { width: '8px', height: '8px' },
            '&::-webkit-scrollbar-thumb': { background: thumb, borderRadius: '8px' },
            '&::-webkit-scrollbar-track': { background: 'transparent' },
          }}
        >
          {isLoading ? (
            loadingState
          ) : paginatedData.length === 0 ? (
            emptyState
          ) : (
            <SimpleGrid minChildWidth={cardMinWidth} spacing={4}>
              {paginatedData.map((item, index) => {
                const rowBgColor = getRowBg
                  ? getRowBg(item)
                  : striped && index % 2 === 1
                  ? stripedBg
                  : tableBg;

                const rowKey = item.id != null ? String(item.id) : `row-${index}`;

                return (
                  <Box
                    className="app-card"
                    key={rowKey}
                    bg={rowBgColor === 'transparent' ? tableBg : rowBgColor}
                    border="1px solid"
                    borderColor={shellBorder}
                    borderRadius="14px"
                    p={4}
                    minW={0}
                    transition="border-color 0.12s ease, box-shadow 0.12s ease"
                    _hover={{ borderColor: cardHoverBorder, boxShadow: shellShadow }}
                  >
                    {renderCard
                      ? renderCard(item, {
                          columns,
                          renderCell: (column) => renderCell(item, column, true),
                          actions: showActionsColumn ? renderActionButtons(item) : null,
                        })
                      : renderDefaultCard(item)}
                  </Box>
                );
              })}
            </SimpleGrid>
          )}
        </Box>
      ) : (
        <Box
          overflowY="auto"
          overflowX="auto"
          height={height}
          position="relative"
          sx={{
            '&::-webkit-scrollbar': { width: '8px', height: '8px' },
            '&::-webkit-scrollbar-thumb': { background: thumb, borderRadius: '8px' },
            '&::-webkit-scrollbar-track': { background: 'transparent' },
          }}
        >
          <Table
            className="app-table"
            variant="simple"
            size={compact ? 'xs' : 'sm'}
            width="max-content"
            minWidth="100%"
            sx={{
              borderCollapse: 'separate',
              borderSpacing: 0,
              th: {
                py: compact ? 2 : 3,
                px: 4,
                fontWeight: 600,
                fontSize: '12px',
                textTransform: 'none',
                letterSpacing: '0.01em',
                color: headerColor,
                bg: headerBg,
                borderBottom: '1px solid',
                borderColor: headerBorder,
                whiteSpace: 'nowrap', // headers never wrap
                position: 'sticky',
                top: 0,
                zIndex: 2,
              },
              td: {
                py: compact ? 2 : 2.5,
                px: 4,
                fontSize: 'sm',
                borderBottom: '1px solid',
                borderColor: rowBorder,
                whiteSpace: 'nowrap', // cells stay on one line → no extra row height
                verticalAlign: 'middle',
              },
              'td[data-is-numeric=true]': {
                fontVariantNumeric: 'tabular-nums',
              },
              'tbody tr:last-of-type td': { borderBottom: 'none' },
            }}
          >
            <Thead>
              <Tr>
                {columns.map((column) => (
                  <Th
                    className="app-table-header-cell"
                    key={column.key}
                    width={getColumnWidth(column)}
                    minWidth={column.minWidth || column.width || column.maxWidth || 'auto'}
                    maxWidth={column.maxWidth || column.width || undefined}
                    isNumeric={column.isNumeric}
                    textAlign={column.align}
                  >
                    <Flex align="center" justify={column.isNumeric ? 'flex-end' : 'flex-start'}>
                      {column.header}

                      {column.tooltip && (
                        <Tooltip borderRadius="8px" hasArrow label={column.tooltip}>
                          <Box as="span" ml={1} fontSize="xs" opacity={0.6} cursor="help">ⓘ</Box>
                        </Tooltip>
                      )}

                      {column.sortable && (
                        <>
                          {/* small indicator of the active sort */}
                          {sort.key === column.key && sort.direction && (
                            <Box as="span" ml={1.5} color="blue.500" display="inline-flex">
                              {sort.direction === 'asc' ? <FiArrowUp size={12} /> : <FiArrowDown size={12} />}
                            </Box>
                          )}

                          <Menu isLazy placement="bottom-end">
                            <MenuButton
                              as={IconButton}
                              aria-label={`Sort ${column.header}`}
                              icon={<FiMoreVertical />}
                              size="xs"
                              variant="ghost"
                              ml={1}
                              minW="22px"
                              h="22px"
                              borderRadius="6px"
                            />
                            {/* Portal is required: the table container has overflow, which would clip the menu */}
                            <Portal>
                              <MenuList minW="160px" fontSize="sm" zIndex={20}>
                                <MenuItem
                                  icon={<FiArrowUp />}
                                  onClick={() => handleSort(column.key, 'asc')}
                                  fontWeight={sort.key === column.key && sort.direction === 'asc' ? 600 : 400}
                                  color="green.500"
                                >
                                  Sort Ascending
                                </MenuItem>
                                <MenuItem
                                  icon={<FiArrowDown />}
                                  color="red.500"
                                  onClick={() => handleSort(column.key, 'desc')}
                                  fontWeight={sort.key === column.key && sort.direction === 'desc' ? 600 : 400}
                                >
                                  Sort Descending
                                </MenuItem>
                                {sort.key === column.key && sort.direction && (
                                  <>
                                    <MenuDivider />
                                    <MenuItem color="gray.700" icon={<FiX />} onClick={() => handleSort(null, null)}>
                                      Clear Sort
                                    </MenuItem>
                                  </>
                                )}
                              </MenuList>
                            </Portal>
                          </Menu>
                        </>
                      )}
                    </Flex>
                  </Th>
                ))}

                {showActionsColumn && (
                  <Th
                    className="app-table-header-cell"
                    w="1%"
                    textAlign="center"
                    position="sticky"
                    right={0}
                    zIndex={3}
                  >
                    Actions
                  </Th>
                )}
              </Tr>
            </Thead>

            <Tbody>
              {isLoading ? (
                <Tr>
                  <Td colSpan={colSpan} border="none !important">
                    {loadingState}
                  </Td>
                </Tr>
              ) : paginatedData.length === 0 ? (
                <Tr>
                  <Td colSpan={colSpan} border="none !important">
                    {emptyState}
                  </Td>
                </Tr>
              ) : (
                paginatedData.map((item, index) => {
                  const rowBgColor = getRowBg
                    ? getRowBg(item)
                    : striped && index % 2 === 1
                    ? stripedBg
                    : 'transparent';

                  const rowKey = item.id != null ? String(item.id) : `row-${index}`;

                  return (
                    <Tr
                      className="app-table-row"
                      key={rowKey}
                      role="group"
                      _hover={{ bg: rowHoverBg }}
                      transition="background 0.12s ease"
                      bg={rowBgColor}
                    >
                      {columns.map((column) => {
                        const constrained = !!(column.maxWidth || column.width);
                        return (
                          <Td
                            className="app-table-cell"
                            key={`${rowKey}-${column.key}`}
                            minWidth={column.minWidth || 'auto'}
                            isNumeric={column.isNumeric}
                            textAlign={column.align}
                            whiteSpace={column.wrap ? 'normal' : 'nowrap'}
                          >
                            <Box
                              width={getColumnWidth(column)}
                              maxWidth={column.maxWidth || column.width || undefined}
                              overflow={constrained ? 'hidden' : 'visible'}
                              textOverflow={constrained ? 'ellipsis' : 'clip'}
                              whiteSpace={column.wrap ? 'normal' : 'nowrap'}
                            >
                              {renderCell(item, column)}
                            </Box>
                          </Td>
                        );
                      })}

                      {showActionsColumn && (
                        <Td
                          className="app-table-cell"
                          position="sticky"
                          right={0}
                          bg={rowBgColor === 'transparent' ? tableBg : rowBgColor}
                          _groupHover={{ bg: rowHoverBg }}
                          textAlign="center"
                        >
                          {renderActionButtons(item)}
                        </Td>
                      )}
                    </Tr>
                  );
                })
              )}
            </Tbody>
          </Table>
        </Box>
      )}

      <TablePagination
        page={activePage}
        pageSize={activePageSize}
        total={totalItems}
        onPageChange={handlePageChange}
        onPageSizeChange={(size) => {
          if (serverPagination) {
            onPageSizeChange?.(size);
          } else {
            setPageSizeLocal(size);
            setCurrentPage(1);
          }
        }}
        isDisabled={isPaginationDisabled}
      />
    </Box>
  );
};

export default DataTable;