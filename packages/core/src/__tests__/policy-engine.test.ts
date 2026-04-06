import { describe, expect, it } from 'vitest'
import { PolicyEngine } from '../permission/policy-engine.js'
import { ApprovalMode, PolicyDecision } from '../permission/types.js'

describe('PolicyEngine', () => {
  describe('YOLO mode', () => {
    it('allows everything', () => {
      const engine = new PolicyEngine(ApprovalMode.YOLO)
      expect(engine.check('bash')).toBe(PolicyDecision.ALLOW)
      expect(engine.check('write_file')).toBe(PolicyDecision.ALLOW)
      expect(engine.check('unknown_tool')).toBe(PolicyDecision.ALLOW)
    })
  })

  describe('DEFAULT mode', () => {
    it('allows read-only tools', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT)
      expect(engine.check('read_file', { readOnly: true })).toBe(PolicyDecision.ALLOW)
      expect(engine.check('glob')).toBe(PolicyDecision.ALLOW)
      expect(engine.check('read_file')).toBe(PolicyDecision.ALLOW)
    })

    it('asks for bash', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT)
      expect(engine.check('bash')).toBe(PolicyDecision.ASK_USER)
    })

    it('asks for write_file', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT)
      expect(engine.check('write_file')).toBe(PolicyDecision.ASK_USER)
    })

    it('asks for edit_file', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT)
      expect(engine.check('edit_file')).toBe(PolicyDecision.ASK_USER)
    })
  })

  describe('AUTO_EDIT mode', () => {
    it('allows file writes and edits without asking', () => {
      const engine = new PolicyEngine(ApprovalMode.AUTO_EDIT)
      expect(engine.check('write_file')).toBe(PolicyDecision.ALLOW)
      expect(engine.check('edit_file')).toBe(PolicyDecision.ALLOW)
    })

    it('still asks for bash', () => {
      const engine = new PolicyEngine(ApprovalMode.AUTO_EDIT)
      expect(engine.check('bash')).toBe(PolicyDecision.ASK_USER)
    })
  })

  describe('STRICT mode', () => {
    it('asks for read-only tools', () => {
      const engine = new PolicyEngine(ApprovalMode.STRICT)
      expect(engine.check('read_file', { readOnly: true })).toBe(PolicyDecision.ASK_USER)
    })

    it('asks for everything', () => {
      const engine = new PolicyEngine(ApprovalMode.STRICT)
      expect(engine.check('read_file')).toBe(PolicyDecision.ASK_USER)
      expect(engine.check('bash')).toBe(PolicyDecision.ASK_USER)
      expect(engine.check('glob')).toBe(PolicyDecision.ASK_USER)
    })
  })

  describe('custom rules', () => {
    it('respects an ALLOW rule that overrides default', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT, [
        { toolName: 'bash', decision: PolicyDecision.ALLOW, priority: 10 },
      ])
      expect(engine.check('bash')).toBe(PolicyDecision.ALLOW)
    })

    it('respects a DENY rule', () => {
      const engine = new PolicyEngine(ApprovalMode.YOLO, [
        { toolName: 'write_file', decision: PolicyDecision.DENY, priority: 10 },
      ])
      expect(engine.check('write_file')).toBe(PolicyDecision.DENY)
    })

    it('wildcard rule applies to all tools', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT, [
        { toolName: '*', decision: PolicyDecision.ALLOW, priority: 5 },
      ])
      expect(engine.check('bash')).toBe(PolicyDecision.ALLOW)
      expect(engine.check('write_file')).toBe(PolicyDecision.ALLOW)
    })

    it('higher priority rule wins over lower', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT, [
        { toolName: 'bash', decision: PolicyDecision.ALLOW, priority: 1 },
        { toolName: 'bash', decision: PolicyDecision.DENY, priority: 10 },
      ])
      expect(engine.check('bash')).toBe(PolicyDecision.DENY)
    })
  })

  describe('addRule', () => {
    it('dynamically adds rules', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT)
      expect(engine.check('bash')).toBe(PolicyDecision.ASK_USER)
      engine.addRule({ toolName: 'bash', decision: PolicyDecision.ALLOW, priority: 10 })
      expect(engine.check('bash')).toBe(PolicyDecision.ALLOW)
    })
  })

  describe('setMode', () => {
    it('changes the approval mode', () => {
      const engine = new PolicyEngine(ApprovalMode.DEFAULT)
      expect(engine.check('bash')).toBe(PolicyDecision.ASK_USER)
      engine.setMode(ApprovalMode.YOLO)
      expect(engine.check('bash')).toBe(PolicyDecision.ALLOW)
      expect(engine.getMode()).toBe(ApprovalMode.YOLO)
    })
  })
})
