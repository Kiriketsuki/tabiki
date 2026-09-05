;(() => {
  const config = window.__trkip_e2e_seed__
  if (!config) {
    return
  }

  const { seedTables, storageKey } = config

  function clone(row) {
    return { ...row }
  }

  function cloneSeed(next) {
    return Object.fromEntries(
      Object.entries(next).map(([name, rows]) => [name, rows.map(clone)]),
    )
  }

  function normalizeSqlValue(sql) {
    return sql.trim().replace(/\s+/g, ' ')
  }

  function splitTopLevelValue(input) {
    const parts = []
    let depth = 0
    let current = ''

    for (const char of input) {
      if (char === '(') depth += 1
      if (char === ')') depth = Math.max(depth - 1, 0)
      if (char === ',' && depth === 0) {
        parts.push(current.trim())
        current = ''
        continue
      }
      current += char
    }

    if (current.trim()) {
      parts.push(current.trim())
    }

    return parts
  }

  function parseLiteralValue(raw) {
    const trimmed = raw.trim()
    if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
      return trimmed.slice(1, -1)
    }
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
      return Number(trimmed)
    }
    return trimmed
  }

  function compareTextValue(value) {
    if (typeof value === 'string') return value
    if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      typeof value === 'bigint'
    ) {
      return String(value)
    }
    return JSON.stringify(value) ?? ''
  }

  function compareValue(left, right) {
    if (left == null && right == null) return 0
    if (left == null) return 1
    if (right == null) return -1
    if (typeof left === 'number' && typeof right === 'number') {
      return left - right
    }
    return compareTextValue(left).localeCompare(compareTextValue(right))
  }

  function buildPredicateValue(whereClause, params) {
    const conditions = whereClause
      .split(/\s+AND\s+/i)
      .map((condition) => condition.trim())
    let cursor = 0

    const predicates = conditions.map((condition) => {
      const inMatch = condition.match(/^(\w+)\s+IN\s*\(([^)]+)\)$/i)
      if (inMatch) {
        const column = inMatch[1]
        const placeholderCount = (inMatch[2].match(/\?/g) ?? []).length
        const values = params.slice(cursor, cursor + placeholderCount)
        cursor += placeholderCount
        return (row) => values.includes(row[column])
      }

      const eqMatch = condition.match(/^(\w+)\s*=\s*\?$/i)
      if (eqMatch) {
        const column = eqMatch[1]
        const value = params[cursor]
        cursor += 1
        return (row) => row[column] === value
      }

      return () => true
    })

    return (row) => predicates.every((predicate) => predicate(row))
  }

  function sortRowsValue(rows, orderClause) {
    const criteria = splitTopLevelValue(orderClause).map((rawCriterion) => {
      const criterion = rawCriterion.trim()
      const coalesceMatch = criterion.match(
        /^COALESCE\((\w+),\s*('(?:[^']*)'|-?\d+(?:\.\d+)?)\)(?:\s+(ASC|DESC))?$/i,
      )
      if (coalesceMatch) {
        const column = coalesceMatch[1]
        const fallback = parseLiteralValue(coalesceMatch[2])
        const direction = (coalesceMatch[3] ?? 'ASC').toUpperCase()
        return {
          direction,
          value: (row) => row[column] ?? fallback,
        }
      }

      const columnMatch = criterion.match(/^(\w+)(?:\s+(ASC|DESC))?$/i)
      if (columnMatch) {
        const column = columnMatch[1]
        const direction = (columnMatch[2] ?? 'ASC').toUpperCase()
        return {
          direction,
          value: (row) => row[column],
        }
      }

      return {
        direction: 'ASC',
        value: () => undefined,
      }
    })

    return [...rows].sort((left, right) => {
      for (const criterion of criteria) {
        const comparison = compareValue(
          criterion.value(left),
          criterion.value(right),
        )
        if (comparison !== 0) {
          return criterion.direction === 'DESC' ? -comparison : comparison
        }
      }
      return 0
    })
  }

  function cascadeDelete(tables, tableName, removedRows) {
    if (removedRows.length === 0) return

    if (tableName === 'bookings') {
      const bookingIds = new Set(removedRows.map((row) => row.id))
      tables.booking_item_links = tables.booking_item_links.filter(
        (row) => !bookingIds.has(row.booking_id),
      )
      tables.booking_attachments = tables.booking_attachments.filter(
        (row) => !bookingIds.has(row.booking_id),
      )
      return
    }

    if (tableName === 'items') {
      const itemIds = new Set(removedRows.map((row) => row.id))
      tables.booking_item_links = tables.booking_item_links.filter(
        (row) => !itemIds.has(row.item_id),
      )
    }
  }

  function hasDuplicate(tables, tableName, row) {
    const rows = tables[tableName] ?? []

    if (tableName === 'booking_item_links') {
      return rows.some(
        (existing) =>
          existing.booking_id === row.booking_id &&
          existing.item_id === row.item_id,
      )
    }

    if ('id' in row) {
      return rows.some((existing) => existing.id === row.id)
    }

    return false
  }

  function executeSelectValue(tables, sql, params) {
    const selectMatch = sql.match(/^SELECT\s+(.+?)\s+FROM\s+/i)
    const tableMatch = sql.match(/FROM\s+(\w+)/i)
    if (!selectMatch || !tableMatch) return []

    const selectedColumns = selectMatch[1].trim()
    const tableName = tableMatch[1].toLowerCase()
    let rows = (tables[tableName] ?? []).map(clone)

    const whereMatch = sql.match(/WHERE\s+(.+?)(?:\s+ORDER\s+BY|\s*$)/i)
    if (whereMatch) {
      rows = rows.filter(buildPredicateValue(whereMatch[1].trim(), params))
    }

    const orderMatch = sql.match(/ORDER\s+BY\s+(.+)$/i)
    if (orderMatch) {
      rows = sortRowsValue(rows, orderMatch[1].trim())
    }

    if (selectedColumns === '*') {
      return rows
    }

    if (/^\w+$/.test(selectedColumns)) {
      return rows.map((row) => ({ [selectedColumns]: row[selectedColumns] }))
    }

    return rows
  }

  function executeInsertValue(tables, sql, params) {
    const match = sql.match(
      /^INSERT(?:\s+OR\s+IGNORE)?\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\([^)]+\)$/i,
    )
    if (!match) return

    const tableName = match[1].toLowerCase()
    const columns = match[2].split(',').map((column) => column.trim())
    const row = {}

    columns.forEach((column, index) => {
      row[column] = params[index] ?? null
    })

    if (!tables[tableName]) {
      tables[tableName] = []
    }

    if (
      /^INSERT\s+OR\s+IGNORE/i.test(sql) &&
      hasDuplicate(tables, tableName, row)
    ) {
      return
    }

    tables[tableName].push(row)
  }

  function executeUpdateValue(tables, sql, params) {
    const tableMatch = sql.match(/^UPDATE\s+(\w+)\s+SET\s+/i)
    const setMatch = sql.match(/\sSET\s+(.+?)\s+WHERE\s+/i)
    const whereMatch = sql.match(/\sWHERE\s+(.+)$/i)
    if (!tableMatch || !setMatch || !whereMatch) return

    const tableName = tableMatch[1].toLowerCase()
    const setColumns = setMatch[1]
      .split(',')
      .map((part) => part.split('=')[0].trim())
    const setValues = params.slice(0, setColumns.length)
    const whereValues = params.slice(setColumns.length)
    const target = (tables[tableName] ?? []).find(
      buildPredicateValue(whereMatch[1].trim(), whereValues),
    )

    if (!target) return

    setColumns.forEach((column, index) => {
      target[column] = setValues[index] ?? null
    })
  }

  function executeDeleteValue(tables, sql, params) {
    const match = sql.match(/^DELETE\s+FROM\s+(\w+)\s+WHERE\s+(.+)$/i)
    if (!match) return

    const tableName = match[1].toLowerCase()
    const predicate = buildPredicateValue(match[2].trim(), params)
    const existingRows = tables[tableName] ?? []
    const removedRows = existingRows.filter(predicate)
    tables[tableName] = existingRows.filter((row) => !predicate(row))
    cascadeDelete(tables, tableName, removedRows)
  }

  function executeValue(tables, sql, params = []) {
    const normalized = normalizeSqlValue(sql)

    if (/^SELECT/i.test(normalized)) {
      return executeSelectValue(tables, normalized, params)
    }
    if (/^INSERT/i.test(normalized)) {
      executeInsertValue(tables, normalized, params)
      return []
    }
    if (/^UPDATE/i.test(normalized)) {
      executeUpdateValue(tables, normalized, params)
      return []
    }
    if (/^DELETE/i.test(normalized)) {
      executeDeleteValue(tables, normalized, params)
      return []
    }

    return []
  }

  const storedTables = sessionStorage.getItem(storageKey)
  const tables = storedTables ? JSON.parse(storedTables) : cloneSeed(seedTables)

  function persistTables() {
    sessionStorage.setItem(storageKey, JSON.stringify(tables))
  }

  persistTables()

  window.__e2e_db__ = {
    init: () => Promise.resolve(),
    execute: (sql, params) => {
      const rows = executeValue(tables, sql, params ?? [])
      persistTables()
      return Promise.resolve(rows)
    },
    executeBatch: (statements) => {
      for (const statement of statements) {
        executeValue(tables, statement.sql, statement.params ?? [])
      }
      persistTables()
      return Promise.resolve()
    },
    getDatabase: () => 0,
  }
})()
