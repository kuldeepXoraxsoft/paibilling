/*
 * IMPORTS
 */
import React from 'react' // Npm: react.js library.
import PropTypes from 'prop-types' // Npm: react.js library.
import { HiMagnifyingGlassCircle, HiXMark } from "react-icons/hi2";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Input,
  Portal,
  Select,
  Text
} from '@chakra-ui/react' // Npm: Chakra UI components.
import { FiX } from 'react-icons/fi';


/*
 * STYLES
 */
import './index.css'


/*
 * OBJECTS
 */
const MemoizedInputBase = React.forwardRef(({
  name,
  label,
  placeholder,
  containerStyle,
  type,
  data,
  value,
  color = '#2B3674',
  labelColor,
  bg = 'gray.100',
  onChange,
  error,
  icon,
  isRequired,
  isInvalid,
  disabled,
  isMultiple,
  useFormControl = false,
  ...props
}, ref) => {
   const controlledValue = value ?? data

  // ★ YE BLOCK ADD KARO — abhi missing tha
  const [tagInput, setTagInput] = React.useState('')

  const tags = Array.isArray(controlledValue)
    ? controlledValue
    : (controlledValue ? String(controlledValue).split(',').map(s => s.trim()).filter(Boolean) : [])

  const commitTag = () => {
    const trimmed = tagInput.trim()
    if (!trimmed || tags.includes(trimmed)) { setTagInput(''); return }
    onChange?.({ target: { name, value: [...tags, trimmed] } })
    setTagInput('')
  }

  const removeTag = (idx) => {
    onChange?.({ target: { name, value: tags.filter((_, i) => i !== idx) } })
  }

  const handleTagKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commitTag()
    } else if (e.key === 'Backspace' && !tagInput && tags.length > 0) {
      removeTag(tags.length - 1)
    }
  }

  const shouldWrap = useFormControl || !!label || !!isMultiple || !!error

  if (!shouldWrap && !isMultiple) {
    return (
      <Input
        ref={ref}
        style={{ 'boxShadow': isInvalid ? '0 0 0 1.5px #EE5D50' : void 0, color, 'border': 'none' }}
        placeholder={placeholder}
        _placeholder={{ 'color': color ?? '#837d7d' }}
        value={controlledValue}
        name={name}
        minH='30px'
        borderRadius='12px'
        onChange={onChange}
        type={type}
        bg={bg}
        disabled={disabled}
        {...props}
      />
    )
  }

  return (
    <Flex w='inherit' className='memoizedInput' direction='column'>
      <Flex w='inherit' style={containerStyle} direction='column'>
        <FormControl w='inherit' color={color} className={isInvalid ? 'inputInvalid' : disabled ? 'disabled' : void 0} isInvalid={isInvalid}>
        {
          label ? (
            <FormLabel color={labelColor}>
              {isRequired ? <Text display='flex' flexDirection='row'>{label}<Text color='red'>*</Text></Text> : <Text>{label}</Text>}
            </FormLabel>
          ) : void 0
        }
        {
         isMultiple ? (
              <Flex
                // className='rti--container'
                boxShadow={isInvalid ? '0 0 0 1.5px #EE5D50' : void 0}
                w='inherit'
                wrap='wrap'
                align='center'
                overflowY='auto'
                borderRadius='12px'
                opacity={disabled ? 0.5 : 1}
                bg={bg}
                color={color}
                px={2}
                py={1}
              >
                {tags.map((tag, idx) => (
                  <Flex key={`${tag}-${idx}`} className='rti--tag' align='center'>
                    <Text as='span' noOfLines={1}>{tag}</Text>
                    {!disabled && (
                      <Box
                        as='button'
                        type='button'
                        display='flex'
                        alignItems='center'
                        ml='6px'
                        cursor='pointer'
                        onClick={() => removeTag(idx)}
                        aria-label={`Remove ${tag}`}
                      >
                        <FiX size={14} />
                      </Box>
                    )}
                  </Flex>
                ))}
                <Input
                  className='rti--input'
                  style={{ color, border: 'none', boxShadow: 'none' }}
                  placeholder={tags.length === 0 ? placeholder : ''}
                  _placeholder={{ 'color': color ?? '#837d7d' }}
                  value={tagInput}
                  name={name}
                  flex='1'
                  minW='80px'
                  minH='24px'
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={handleTagKeyDown}
                  onBlur={commitTag}
                  type='text'
                  bg='transparent'
                  disabled={disabled}
                  {...props}
                />
              </Flex>
            )  : (
            <Flex w='inherit' position='relative'>
              <Input
                ref={ref}
                style={{ 'boxShadow': isInvalid ? '0 0 0 1.5px #EE5D50' : void 0, color, 'border': 'none' }}
                placeholder={placeholder}
                _placeholder={{ 'color': color ?? '#000' }}
                value={controlledValue}
                name={name}
                w='inherit'
                minH='30px'
                borderRadius='12px'
                onChange={onChange}
                type={type}
                bg={bg}
                disabled={disabled}
                {...props}
              />
              {icon ? icon : void 0}
            </Flex>
          )
        }
        {isInvalid && error ? (<FormErrorMessage>{error}</FormErrorMessage>) : void 0}
      </FormControl>
    </Flex>
  </Flex>
  )
})
MemoizedInputBase.displayName = 'MemoizedInputBase'

const MemoizedSelectBase = React.forwardRef(({
  name,
  label,
  disabled,
  containerStyle,
  color = '#2B3674',
  error,
  bg = 'gray.100',
  placeholder,
  labelColor,
  icon,
  onChange,
  isInvalid,
  isRequired,
  data,
  value,
  options = [],
  children,
  useFormControl = false,
  ...props
}, ref) => {
  const controlledValue = value ?? data
  const shouldWrap = useFormControl || !!label || !!error

  const selectNode = (
    <Select
      ref={ref}
      className={isInvalid ? 'inputInvalid' : void 0}
      style={{ 'boxShadow': isInvalid ? '0 0 0 1.5px #EE5D50' : void 0, 'border': 'none' }}
      value={controlledValue}
      border='none'
      outline={0}
      minH='35px'
      placeholder={placeholder}
      name={name}
      w='inherit'
      p={0}
      borderRadius='12px'
      bg={isInvalid ? 'white' : bg}
      disabled={disabled}
      onChange={onChange}
      _placeholder={{ color }}
      color={color}
      _focus={{ 'borderColor': 'none' }}
      _hover={{ bg }}
      sx={{
        '&': {
          'fontSize': '15px',
          'color': '' === (controlledValue ?? '') ? 'black' : 'current'
        },
        "& option[value='']": { 'fontSize': '15px', 'color': 'black' },
        "& :not(option[value=''])": { 'fontSize': '15px', 'color': 'black' }
      }}
      {...props}>
      {children ? children : options.map((item, index) => {
        if (typeof item === 'object' && item !== null) {
          return (
            <option key={index} value={item.value}>
              {item.label}
            </option>
          )
        }
        return (
          <option key={index} value={item}>
            {item}
          </option>
        )
      })}
    </Select>
  )

  if (!shouldWrap) {
    return selectNode
  }

  return (
    <Flex w='inherit' alignItems='center' className='memoizedInput' style={containerStyle} direction='column' borderRadius={12}>
      <FormControl position='relative' w='inherit' isRequired={isRequired} isInvalid={isInvalid}>
        {label ? <FormLabel w='inherit' display='flex' color={labelColor}><Text fontWeight={500}>{label}</Text></FormLabel> : void 0}
        <Flex w='inherit' position='relative'>
          {selectNode}
          {icon ? icon : void 0}
        </Flex>
        {isInvalid && error ? (<FormErrorMessage>{error}</FormErrorMessage>) : void 0}
      </FormControl>
    </Flex>
  )
})
MemoizedSelectBase.displayName = 'MemoizedSelectBase'

const MENU_MAX_HEIGHT = 260
const MENU_MIN_WIDTH = 240
const MENU_GAP = 6
const MENU_EDGE = 8

/*
 * MemoizedSearchSelect
 *
 *  data           text shown in the box (the committed selection, or the search text if the
 *                 parent keeps it via onChange).
 *  options        array of strings.
 *  onSelect(e)    e.target.value = chosen label, or "" when the user clears the box.
 *  onChange(e)    every keystroke. Also called with "" when the user clears the box,
 *                 so a parent that stores the search text is reset too.
 *  revertOnBlur   when the user typed something but never picked an option, put the box back to
 *                 `data` on blur / Escape / Tab (use when `data` is derived from a real selection).
 *  filterLocally  false = options are already filtered by the server, show them as they are.
 *
 * The menu is rendered in a portal with position: fixed, so it is never clipped by an
 * ancestor with overflow:hidden (cards, tables) and always sits above page content.
 * Inside a modal it stays in place (a portal would break the modal's scroll-lock).
 */
const MemoizedSearchSelectBase = React.forwardRef(({
  name,
  label,
  disabled,
  containerStyle,
  color = '#2B3674',
  error,
  placeholder,
  labelColor,
  onChange,
  onSelect,
  isInvalid,
  iconColor,
  isRequired,
  data,
  bg = 'gray.100',
  options = [],
  revertOnBlur = false,
  filterLocally = true,
  ...props
}, ref) => {
  const [value, setValue] = React.useState(data ?? '')
  // true while the user is typing a search term; false when `value` is a committed selection.
  // Only a typed term filters the list, so re-opening after a selection shows ALL options.
  const [isTyping, setIsTyping] = React.useState(false)
  const [isOpen, setIsOpen] = React.useState(false)
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1)
  const [menuPos, setMenuPos] = React.useState(null)
  const [inPlace, setInPlace] = React.useState(false)

  const wrapperRef = React.useRef(null)
  const anchorRef = React.useRef(null)
  const listRef = React.useRef(null)
  const inputRef = React.useRef(null)
  const itemRefs = React.useRef([])
  const valueRef = React.useRef(value)
  valueRef.current = value
  const committedRef = React.useRef(data ?? '')

  const setInputRef = React.useCallback((node) => {
    inputRef.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref])

  // Parent changed `data`. An echo of what the user just typed must not reset the typing state.
  React.useEffect(() => {
    const next = data ?? ''
    committedRef.current = next
    if (next !== valueRef.current) {
      setValue(next)
      setIsTyping(false)
    }
  }, [data])

  const search = React.useMemo(() => {
    const list = Array.isArray(options) ? options : []
    const term = isTyping ? String(value ?? '').trim().toLowerCase() : ''
    if (!filterLocally || !term) return list
    return list.filter((item) => String(item).toLowerCase().includes(term))
  }, [options, value, isTyping, filterLocally])

  const closeMenu = React.useCallback(() => {
    setIsOpen(false)
    setHighlightedIndex(-1)
    if (revertOnBlur && isTyping) {
      setValue(committedRef.current)
      setIsTyping(false)
    }
  }, [revertOnBlur, isTyping])

  const closeMenuRef = React.useRef(closeMenu)
  closeMenuRef.current = closeMenu

  const commit = (item) => {
    setValue(item)
    setIsTyping(false)
    setIsOpen(false)
    setHighlightedIndex(-1)
    onSelect?.({ target: { value: item, name } })
  }

  const clear = () => {
    setValue('')
    setIsTyping(false)
    setHighlightedIndex(-1)
    // Reset the parent's search text AND its selection (previously only onSelect fired,
    // so a parent keeping the text in onChange stayed filtered by the old term).
    onChange?.({ target: { value: '', name } })
    onSelect?.({ target: { value: '', name } })
    inputRef.current?.focus()
    setIsOpen(true)
  }

  // Close on outside mousedown. The portal menu is NOT inside wrapperRef, so check it too,
  // otherwise mousedown on an item would close the menu before its click registers.
  React.useEffect(() => {
    if (!isOpen) return undefined
    const handle = (event) => {
      const t = event.target
      if (wrapperRef.current?.contains(t) || listRef.current?.contains(t)) return
      closeMenuRef.current()
    }
    document.addEventListener('mousedown', handle)
    document.addEventListener('touchstart', handle)
    return () => {
      document.removeEventListener('mousedown', handle)
      document.removeEventListener('touchstart', handle)
    }
  }, [isOpen])

  React.useEffect(() => {
    if (disabled && isOpen) closeMenuRef.current()
  }, [disabled, isOpen])

  // Decide where the menu lives each time it opens.
  React.useLayoutEffect(() => {
    if (isOpen) setInPlace(Boolean(anchorRef.current?.closest('[role="dialog"]')))
  }, [isOpen])

  const updateMenuPos = React.useCallback(() => {
    const el = anchorRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > window.innerHeight) {
      closeMenuRef.current() // input scrolled out of view
      return
    }
    const vw = window.innerWidth
    const vh = window.innerHeight
    const width = Math.min(Math.max(r.width, MENU_MIN_WIDTH), vw - MENU_EDGE * 2)
    const left = Math.min(Math.max(r.left, MENU_EDGE), vw - width - MENU_EDGE)
    const below = vh - r.bottom - MENU_GAP - MENU_EDGE
    const above = r.top - MENU_GAP - MENU_EDGE
    const openUp = below < 180 && above > below
    setMenuPos({
      left,
      width,
      maxHeight: Math.max(120, Math.min(MENU_MAX_HEIGHT, openUp ? above : below)),
      ...(openUp ? { bottom: vh - r.top + MENU_GAP } : { top: r.bottom + MENU_GAP })
    })
  }, [])

  React.useLayoutEffect(() => {
    if (!isOpen || inPlace) return undefined
    updateMenuPos()
    window.addEventListener('resize', updateMenuPos)
    window.addEventListener('scroll', updateMenuPos, true) // capture: any scrolling ancestor
    return () => {
      window.removeEventListener('resize', updateMenuPos)
      window.removeEventListener('scroll', updateMenuPos, true)
    }
  }, [isOpen, inPlace, updateMenuPos])

  // Keep the highlighted row inside the visible part of the list.
  React.useEffect(() => {
    if (highlightedIndex >= 0) itemRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' })
  }, [highlightedIndex])

  // The list changed under the highlight (typing / new options): drop it.
  React.useEffect(() => {
    setHighlightedIndex(-1)
  }, [search])

  const handleKeyDown = (e) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!isOpen) { setIsOpen(true); return }
        if (search.length) setHighlightedIndex((p) => (p < search.length - 1 ? p + 1 : 0))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!isOpen) { setIsOpen(true); return }
        if (search.length) setHighlightedIndex((p) => (p > 0 ? p - 1 : search.length - 1))
        break
      case 'Enter':
        if (isOpen && highlightedIndex >= 0 && highlightedIndex < search.length) {
          e.preventDefault()
          commit(search[highlightedIndex])
        }
        break
      case 'Escape':
        if (isOpen) { e.preventDefault(); closeMenu() }
        break
      case 'Tab':
        if (isOpen) closeMenu()
        break
      default:
        break
    }
  }

  const showMenu = isOpen && !disabled && (search.length > 0 || isTyping)

  const menuItems = search.length > 0 ? (
    search.map((item, index) => {
      const selected = !isTyping && String(item) === String(value)
      const highlighted = highlightedIndex === index
      return (
        <Box key={`${item}-${index}`} ref={(el) => { itemRefs.current[index] = el }} role='option' aria-selected={selected}>
          <Button
            bg={highlighted ? 'blue.50' : selected ? 'gray.50' : 'transparent'}
            color={highlighted || selected ? 'blue.600' : 'gray.600'}
            fontSize='md'
            height='100%'
            minH='40px'
            fontWeight={selected ? 600 : 500}
            justifyContent='start'
            textAlign='left'
            whiteSpace='normal'
            w='100%'
            borderRadius={0}
            onMouseEnter={() => setHighlightedIndex(index)}
            onClick={() => commit(item)}
            _hover={{ bg: 'gray.100', color: 'gray.500' }}
            _active={{ bg: 'gray.100' }}>
            {item}
          </Button>
        </Box>
      )
    })
  ) : (
    <Text px={4} py={3} fontSize='sm' color='gray.500'>No results found</Text>
  )

  const menuStyleProps = {
    bg: 'white',
    color: 'inherit',
    border: '1px solid',
    borderColor: 'gray.200',
    borderRadius: '12px',
    boxShadow: 'lg',
    py: 2,
    overflowY: 'auto',
    overscrollBehavior: 'contain'
  }

  return (
    <Flex w='inherit' className='memoizedInput' style={containerStyle} direction='column' ref={wrapperRef}>
      <FormControl w='inherit' isRequired={isRequired} color={color} isInvalid={isInvalid}>
        {label ? (<FormLabel w='inherit' color={labelColor}>{label}</FormLabel>) : void 0}
        <Flex w='inherit' position='relative' align='center' ref={anchorRef}>
          <Input
            {...props}
            ref={setInputRef}
            style={{ 'boxShadow': isInvalid ? '0 0 0 1.5px #EE5D50' : void 0, 'border': 'none' }}
            placeholder={placeholder}
            _placeholder={{ color }}
            name={name}
            bg={bg}
            pr='64px'
            minH='20px'
            h={'35px'}
            w='inherit'
            borderRadius='12px'
            disabled={disabled}
            autoComplete='off'
            role='combobox'
            aria-expanded={showMenu}
            aria-autocomplete='list'
            value={value}
            onFocus={() => !disabled && setIsOpen(true)}
            onClick={() => !disabled && setIsOpen(true)}
            onKeyDown={handleKeyDown}
            onChange={(i) => {
              setValue(i.target.value)
              setIsTyping(true)
              setIsOpen(true)
              setHighlightedIndex(-1)
              onChange?.(i)
            }}
          />
          <Flex position='absolute' right='10px' align='center' gap={1}>
            {value && !disabled && (
              <Box
                as='button'
                type='button'
                aria-label='Clear selection'
                cursor='pointer'
                color='gray.500'
                display='flex'
                _hover={{ color: 'red.500' }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={clear}>
                <HiXMark size={18} />
              </Box>
            )}
            <Box pointerEvents='none' display='flex'>
              <HiMagnifyingGlassCircle size={22} color={iconColor} />
            </Box>
          </Flex>

          {showMenu && inPlace && (
            <Box
              ref={listRef}
              role='listbox'
              position='absolute'
              top='calc(100% + 6px)'
              left={0}
              minW='100%'
              maxH={`${MENU_MAX_HEIGHT}px`}
              zIndex={1500}
              onMouseDown={(e) => e.preventDefault()}
              {...menuStyleProps}>
              {menuItems}
            </Box>
          )}
        </Flex>

        {showMenu && !inPlace && menuPos && (
          <Portal>
            <Box
              ref={listRef}
              role='listbox'
              position='fixed'
              zIndex={2000}
              style={menuPos}
              onMouseDown={(e) => e.preventDefault()}
              {...menuStyleProps}>
              {menuItems}
            </Box>
          </Portal>
        )}

        {/* Must live inside FormControl, otherwise Chakra renders nothing. */}
        {isInvalid && error ? (<FormErrorMessage>{error}</FormErrorMessage>) : void 0}
      </FormControl>
    </Flex>
  )
})
MemoizedSearchSelectBase.displayName = 'MemoizedSearchSelectBase'



/*
 * PROPTYPES
 */
MemoizedInputBase.propTypes = {
  'name': PropTypes.string,
  'label': PropTypes.string,
  'placeholder': PropTypes.string,
  'type': PropTypes.string,
  'data': PropTypes.any,
  'value': PropTypes.any,
  'onChange': PropTypes.func,
  'isInvalid': PropTypes.bool,
  'error': PropTypes.string,
  'isRequired': PropTypes.bool,
  'disabled': PropTypes.bool,
  'containerStyle': PropTypes.object,
  'color': PropTypes.string,
  'isMultiple': PropTypes.bool,
  'useFormControl': PropTypes.bool,
  'bg': PropTypes.string,
  'icon': PropTypes.any,
  'labelColor': PropTypes.string
}
MemoizedSearchSelectBase.propTypes = {
  'revertOnBlur': PropTypes.bool,
  'filterLocally': PropTypes.bool,
  'name': PropTypes.string,
  'label': PropTypes.string,
  'placeholder': PropTypes.string,
  'onChange': PropTypes.func,
  'onSelect': PropTypes.func,
  'isInvalid': PropTypes.bool,
  'data': PropTypes.any,
  'options': PropTypes.array,
  'props': PropTypes.object,
  'isRequired': PropTypes.bool,
  'disabled': PropTypes.bool,
  'iconColor': PropTypes.string,
  'containerStyle': PropTypes.object,
  'color': PropTypes.string,
  'error': PropTypes.string,
  'bg': PropTypes.string,
  'labelColor': PropTypes.string
}
MemoizedSelectBase.propTypes = {
  'name': PropTypes.string,
  'label': PropTypes.string,
  'placeholder': PropTypes.string,
  'onChange': PropTypes.func,
  'isInvalid': PropTypes.bool,
  'data': PropTypes.any,
  'value': PropTypes.any,
  'options': PropTypes.array,
  'children': PropTypes.node,
  'props': PropTypes.object,
  'isRequired': PropTypes.bool,
  'disabled': PropTypes.bool,
  'containerStyle': PropTypes.object,
  'color': PropTypes.string,
  'error': PropTypes.string,
  'bg': PropTypes.string,
  'icon': PropTypes.any,
  'labelColor': PropTypes.string
}


const MemoizedInput = React.memo(MemoizedInputBase)
const MemoizedSelect = React.memo(MemoizedSelectBase)
const MemoizedSearchSelect = React.memo(MemoizedSearchSelectBase)


/*
 * EXPORTS
 */
export { MemoizedInput, MemoizedSelect, MemoizedSearchSelect }