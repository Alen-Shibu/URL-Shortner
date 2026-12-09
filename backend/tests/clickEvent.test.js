import { describe, expect, it } from 'vitest'
import ClickEvent from '../models/clickEvent.js'

describe('click event idempotency index', () => {
    it('uses a sparse unique event ID index to deduplicate queue retries', () => {
        const indexes = ClickEvent.schema.indexes()
        expect(indexes).toContainEqual([
            { eventId: 1 },
            expect.objectContaining({ unique: true, sparse: true })
        ])
    })
})
