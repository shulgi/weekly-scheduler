'use client'

import React, { useState, useEffect, useRef } from 'react'
import { Plus, Trash2, Copy, Calendar, LogOut, Eye, EyeOff, User, Settings, Home, Clock, Keyboard, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { ScheduleService } from '@/lib/scheduleService'
import type { ScheduleEntry, UserProfile } from '@/types'
import Link from 'next/link'
import { useToast } from './Toast'

interface WeeklySchedulerProps {
  onSignOut: () => void
  profile: UserProfile | null
}

const WeeklyScheduler = ({ onSignOut, profile }: WeeklySchedulerProps) => {
  const [currentWeek, setCurrentWeek] = useState(new Date())
  const [scheduleData, setScheduleData] = useState<{ [dayIndex: number]: ScheduleEntry[] }>({})
  const [showTextOutput, setShowTextOutput] = useState(false)
  const [loading, setLoading] = useState(false)
  const [userEmail, setUserEmail] = useState('')
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false)
  const { addToast } = useToast()
  const containerRef = useRef<HTMLDivElement>(null)

  // Generate time options in 15-minute intervals (24h format)
  const generateTimeOptions = () => {
    const times = []
    for (let hour = 0; hour < 24; hour++) {
      for (let minute = 0; minute < 60; minute += 15) {
        const timeString = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
        times.push(timeString)
      }
    }
    return times
  }

  const timeOptions = generateTimeOptions()

  // Get the Monday of the current week
  const getMonday = (date: Date) => {
    const d = new Date(date)
    const day = d.getDay()
    const diff = d.getDate() - day + (day === 0 ? -6 : 1)
    return new Date(d.setDate(diff))
  }

  // Format date for display
  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-US', { 
      month: '2-digit', 
      day: '2-digit',
      year: 'numeric'
    })
  }

  // Get week string for storage key
  const getWeekKey = (date: Date) => {
    const monday = getMonday(date)
    return formatDate(monday)
  }

  // Get dates for the current week
  const getWeekDates = (startDate: Date) => {
    const dates = []
    const monday = getMonday(startDate)
    
    for (let i = 0; i < 7; i++) {
      const date = new Date(monday)
      date.setDate(monday.getDate() + i)
      dates.push(date)
    }
    return dates
  }

  const weekDates = getWeekDates(currentWeek)
  const weekKey = getWeekKey(currentWeek)

  // Day names
  const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

  // Load user info and schedule data
  useEffect(() => {
    const loadUserAndSchedule = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (user?.email) {
        setUserEmail(user.email)
      }
      
      setLoading(true)
      const weekSchedule = await ScheduleService.getWeekSchedule(weekKey)
      setScheduleData(weekSchedule)
      setLoading(false)
    }

    loadUserAndSchedule()
  }, [weekKey])

  // Add new entry to a day
  const addEntry = async (dayIndex: number, startTime = '09:00') => {
    const newEntry = {
      startTime: startTime,
      endTime: '',
      description: '',
      isPrivate: false
    }

    const savedEntry = await ScheduleService.saveEntry(weekKey, dayIndex, newEntry)
    if (savedEntry) {
      setScheduleData(prev => ({
        ...prev,
        [dayIndex]: [...(prev[dayIndex] || []), savedEntry]
      }))
      addToast(`Added entry to ${dayNames[dayIndex]}`, 'success', 2000)
    } else {
      addToast('Failed to add entry', 'error')
    }
  }

  // Find next available time slot
  const getNextAvailableTime = (dayEntries: ScheduleEntry[]) => {
    if (dayEntries.length === 0) return '09:00'
    
    const timeToMinutes = (timeStr: string) => {
      const [hours, minutes] = timeStr.split(':').map(Number)
      return hours * 60 + minutes
    }
    
    const minutesToTime = (minutes: number) => {
      const hours = Math.floor(minutes / 60)
      const mins = minutes % 60
      return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`
    }
    
    const busySlots = dayEntries.map(entry => ({
      start: timeToMinutes(entry.startTime),
      end: entry.endTime ? timeToMinutes(entry.endTime) : timeToMinutes(entry.startTime) + 60
    })).sort((a, b) => a.start - b.start)
    
    for (let i = 0; i < busySlots.length - 1; i++) {
      const gapStart = busySlots[i].end
      const gapEnd = busySlots[i + 1].start
      if (gapEnd - gapStart >= 15) {
        return minutesToTime(gapStart)
      }
    }
    
    const lastEntry = busySlots[busySlots.length - 1]
    const nextTime = lastEntry.end
    
    if (nextTime >= 24 * 60) return '09:00'
    
    return minutesToTime(nextTime)
  }

  // Check for time conflicts
  const hasTimeConflict = (currentEntry: ScheduleEntry, allEntries: ScheduleEntry[]) => {
    return allEntries.some(entry => {
      if (entry.id === currentEntry.id) return false
      
      const timeToMinutes = (timeStr: string) => {
        const [hours, minutes] = timeStr.split(':').map(Number)
        return hours * 60 + minutes
      }
      
      const currentStart = timeToMinutes(currentEntry.startTime)
      const currentEnd = currentEntry.endTime ? timeToMinutes(currentEntry.endTime) : null
      const otherStart = timeToMinutes(entry.startTime)
      const otherEnd = entry.endTime ? timeToMinutes(entry.endTime) : null
      
      if (currentStart === otherStart) return true
      
      if (otherEnd && currentStart > otherStart && currentStart < otherEnd) return true
      
      if (currentEnd && otherStart > currentStart && otherStart < currentEnd) return true
      
      if (currentEnd && otherEnd) {
        return (currentStart < otherEnd && currentEnd > otherStart)
      }
      
      return false
    })
  }

  // Generate dynamic placeholder text
  const getPlaceholderText = (startTime: string, endTime: string) => {
    const timeTemplates = {
      single: [
        `what am i doing at ${startTime}?`,
        `this is what happens at ${startTime}`,
        `at ${startTime} i will be...`,
        `${startTime} activity`,
        `something wonderful at ${startTime}`,
      ],
      range: [
        `between ${startTime} and ${endTime} i will...`,
        `from ${startTime} to ${endTime} i am...`,
        `${startTime}-${endTime} plans`,
        `what happens from ${startTime} until ${endTime}`,
        `my ${startTime} to ${endTime} activity`,
      ]
    }

    const templates = endTime ? timeTemplates.range : timeTemplates.single
    return templates[Math.floor(Math.random() * templates.length)]
  }

  // Update entry
  const updateEntry = async (dayIndex: number, entryId: string, field: keyof Omit<ScheduleEntry, 'id'>, value: string | boolean) => {
    // Update local state immediately for better UX
    setScheduleData(prev => ({
      ...prev,
      [dayIndex]: prev[dayIndex]?.map(entry =>
        entry.id === entryId ? { ...entry, [field]: value } : entry
      ) || []
    }))

    // Update in database
    const success = await ScheduleService.updateEntry(entryId, { [field]: value })
    if (!success) {
      addToast('Failed to save changes', 'error')
      // Revert the optimistic update
      const weekSchedule = await ScheduleService.getWeekSchedule(weekKey)
      setScheduleData(weekSchedule)
    }
  }

  // Delete entry
  const deleteEntry = async (dayIndex: number, entryId: string) => {
    if (!confirm('Are you sure you want to delete this entry?')) return
    
    const success = await ScheduleService.deleteEntry(entryId)
    if (success) {
      setScheduleData(prev => ({
        ...prev,
        [dayIndex]: prev[dayIndex]?.filter(entry => entry.id !== entryId) || []
      }))
      addToast('Entry deleted', 'success', 2000)
    } else {
      addToast('Failed to delete entry', 'error')
    }
  }

  // Navigate weeks
  const navigateWeek = (direction: number) => {
    const newDate = new Date(currentWeek)
    newDate.setDate(currentWeek.getDate() + (direction * 7))
    setCurrentWeek(newDate)
  }

  // Navigate to today's week
  const navigateToToday = () => {
    setCurrentWeek(new Date())
    addToast('Jumped to current week', 'info', 2000)
  }

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't handle shortcuts when typing in inputs
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
        return
      }

      // Arrow keys for week navigation
      if (e.key === 'ArrowLeft' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        navigateWeek(-1)
      } else if (e.key === 'ArrowRight' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        navigateWeek(1)
      }
      // T for today
      else if (e.key === 't' || e.key === 'T') {
        e.preventDefault()
        navigateToToday()
      }
      // Escape to close text output
      else if (e.key === 'Escape') {
        setShowTextOutput(false)
      }
      // ? to show keyboard shortcuts
      else if (e.key === '?' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setShowKeyboardShortcuts(true)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Generate text version
  const generateTextVersion = () => {
    let text = `Weekly Schedule ${formatDate(weekDates[0])} - ${formatDate(weekDates[6])}\n\n`
    
    weekDates.forEach((date, dayIndex) => {
      const dayEntries = scheduleData[dayIndex] || []
      text += `${dayNames[dayIndex]} ${date.getMonth() + 1}/${date.getDate()}\n`
      
      const publicEntries = dayEntries.filter(entry => !entry.isPrivate)
      
      if (publicEntries.length === 0) {
        text += 'No public plans.\n'
      } else {
        publicEntries
          .sort((a, b) => a.startTime.localeCompare(b.startTime))
          .forEach(entry => {
            const timeRange = entry.endTime ? 
              `${entry.startTime} - ${entry.endTime}` : 
              entry.startTime
            text += `${timeRange} ${entry.description}\n`
          })
      }
      text += '\n'
    })
    
    return text
  }

  // Copy text to clipboard
  const copyToClipboard = async () => {
    try {
      const textVersion = generateTextVersion()
      await navigator.clipboard.writeText(textVersion)
      addToast('Schedule copied to clipboard!', 'success', 2000)
    } catch (error) {
      addToast('Failed to copy to clipboard', 'error')
    }
  }

  // Handle sign out
  const handleSignOut = async () => {
    await supabase.auth.signOut()
    addToast('Signed out successfully', 'info', 2000)
    onSignOut()
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-indigo-100 flex items-center justify-center">
        <div className="text-purple-600 text-xl">Loading your schedule...</div>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="min-h-screen bg-gradient-to-br from-purple-50 to-indigo-100 p-6" tabIndex={-1}>
      <div className="max-w-6xl mx-auto">
        <div className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-purple-100 flex items-center justify-center overflow-hidden">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <User size={20} className="text-purple-400" />
                  )}
                </div>
                <div>
                  <h1 className="text-4xl font-light text-purple-800">Weekly Schedule</h1>
                  <p className="text-purple-600 mt-1">Welcome, {profile?.full_name || userEmail}</p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <Link
                href="/profile"
                className="flex items-center gap-2 px-4 sm:px-5 py-3 bg-white text-purple-600 rounded-xl hover:bg-purple-50 shadow-lg transition-all duration-200 border border-purple-200 text-sm sm:text-base"
              >
                <Settings size={18} />
                <span className="hidden sm:inline">Profile</span>
              </Link>
              <button
                onClick={() => setShowTextOutput(!showTextOutput)}
                className="flex items-center gap-2 px-4 sm:px-5 py-3 bg-white text-purple-600 rounded-xl hover:bg-purple-50 shadow-lg transition-all duration-200 border border-purple-200 text-sm sm:text-base"
              >
                <Calendar size={18} />
                <span className="hidden sm:inline">{showTextOutput ? 'Hide' : 'Show'} Text Version</span>
                <span className="sm:hidden">{showTextOutput ? 'Hide' : 'Show'}</span>
              </button>
              <button
                onClick={copyToClipboard}
                className="flex items-center gap-2 px-4 sm:px-5 py-3 bg-indigo-400 text-white rounded-xl hover:bg-indigo-500 shadow-lg transition-all duration-200 text-sm sm:text-base"
              >
                <Copy size={18} />
                <span className="hidden sm:inline">Copy Schedule</span>
                <span className="sm:hidden">Copy</span>
              </button>
              <button
                onClick={() => setShowKeyboardShortcuts(true)}
                className="flex items-center gap-2 px-4 sm:px-5 py-3 bg-white text-purple-600 rounded-xl hover:bg-purple-50 shadow-lg transition-all duration-200 border border-purple-200 text-sm sm:text-base"
                aria-label="Show keyboard shortcuts"
                title="Keyboard shortcuts (?)"
              >
                <Keyboard size={18} />
                <span className="hidden sm:inline">Shortcuts</span>
              </button>
              <button
                onClick={handleSignOut}
                className="flex items-center gap-2 px-4 sm:px-5 py-3 bg-rose-400 text-white rounded-xl hover:bg-rose-500 shadow-lg transition-all duration-200 text-sm sm:text-base"
              >
                <LogOut size={18} />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center gap-4 mb-6 flex-wrap">
            <button
              onClick={() => navigateWeek(-1)}
              className="px-4 sm:px-6 py-3 bg-white text-purple-600 rounded-xl hover:bg-purple-50 shadow-md transition-all duration-200 border border-purple-200 flex items-center gap-2"
              aria-label="Previous week"
              title="Previous week (←)"
            >
              ← Previous Week
            </button>
            <button
              onClick={navigateToToday}
              className="px-4 py-3 bg-purple-600 text-white rounded-xl hover:bg-purple-700 shadow-md transition-all duration-200 flex items-center gap-2"
              aria-label="Go to current week"
              title="Go to current week (T)"
            >
              <Home size={18} />
              <span className="hidden sm:inline">Today</span>
            </button>
            <span className="text-xl sm:text-2xl font-light text-purple-800 bg-white px-4 sm:px-6 py-3 rounded-xl shadow-md border border-purple-200 text-center">
              {formatDate(weekDates[0])} - {formatDate(weekDates[6])}
            </span>
            <button
              onClick={() => navigateWeek(1)}
              className="px-4 sm:px-6 py-3 bg-white text-purple-600 rounded-xl hover:bg-purple-50 shadow-md transition-all duration-200 border border-purple-200 flex items-center gap-2"
              aria-label="Next week"
              title="Next week (→)"
            >
              Next Week →
            </button>
          </div>
        </div>

        {showTextOutput && (
          <div className="mb-8 p-6 bg-white rounded-2xl shadow-lg border border-purple-200">
            <h3 className="font-medium text-purple-800 mb-4 text-lg">Text Version for Messaging:</h3>
            <pre className="whitespace-pre-wrap text-sm font-mono bg-purple-50 p-4 rounded-xl border border-purple-200 text-purple-700">
              {generateTextVersion()}
            </pre>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {weekDates.map((date, dayIndex) => {
            const dayEntries = scheduleData[dayIndex] || []
            
            return (
              <div key={dayIndex} className="bg-white rounded-2xl p-6 shadow-lg border border-purple-200 hover:shadow-xl transition-all duration-200">
                <div className="flex items-center justify-between mb-5">
                  <h3 className="font-medium text-xl text-purple-800">
                    {dayNames[dayIndex]}
                  </h3>
                  <span className="text-sm text-purple-500 bg-purple-50 px-3 py-1 rounded-full">
                    {date.getMonth() + 1}/{date.getDate()}
                  </span>
                </div>

                <div className="space-y-4 mb-5">
                  {dayEntries.length === 0 ? (
                    <div className="text-center py-8 text-purple-300">
                      <Clock size={32} className="mx-auto mb-2 opacity-50" />
                      <p className="text-sm">No entries yet</p>
                      <p className="text-xs mt-1 opacity-75">Select a time below to add one</p>
                    </div>
                  ) : (
                    dayEntries
                      .sort((a, b) => a.startTime.localeCompare(b.startTime))
                      .map(entry => {
                      const hasConflict = hasTimeConflict(entry, dayEntries)
                      return (
                        <div key={entry.id} className={`p-4 rounded-xl border transition-all duration-200 ${
                          hasConflict 
                            ? 'bg-amber-50 border-amber-200 ring-2 ring-amber-200' 
                            : entry.isPrivate 
                              ? 'bg-slate-100 border-slate-300'
                              : 'bg-purple-50 border-purple-100'
                        }`}>
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              {hasConflict && (
                                <div className="flex items-center gap-1 text-amber-700 text-xs bg-amber-100 px-2 py-1 rounded-full">
                                  <span className="w-2 h-2 bg-amber-400 rounded-full animate-pulse"></span>
                                  Time conflict
                                </div>
                              )}
                              {entry.isPrivate && (
                                <div className="flex items-center gap-1 text-slate-600 text-xs bg-slate-100 px-2 py-1 rounded-full">
                                  <EyeOff size={12} />
                                  Private
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-2 mb-3">
                            <div className="flex items-center gap-1 flex-1">
                              <select
                                value={entry.startTime}
                                onChange={(e) => updateEntry(dayIndex, entry.id, 'startTime', e.target.value)}
                                className={`text-sm border rounded-lg px-2 py-1 bg-white focus:ring-2 transition-all ${
                                  hasConflict
                                    ? 'border-amber-300 text-amber-700 focus:ring-amber-200 focus:border-amber-400'
                                    : 'border-purple-200 text-purple-700 focus:ring-purple-200 focus:border-purple-400'
                                }`}
                                aria-label="Start time"
                              >
                                {timeOptions.map(time => (
                                  <option key={time} value={time}>{time}</option>
                                ))}
                              </select>
                              <span className={`text-sm ${hasConflict ? 'text-amber-400' : 'text-purple-400'}`}>to</span>
                              <select
                                value={entry.endTime}
                                onChange={(e) => updateEntry(dayIndex, entry.id, 'endTime', e.target.value)}
                                className={`text-sm border rounded-lg px-2 py-1 bg-white focus:ring-2 transition-all ${
                                  hasConflict
                                    ? 'border-amber-300 text-amber-700 focus:ring-amber-200 focus:border-amber-400'
                                    : 'border-purple-200 text-purple-700 focus:ring-purple-200 focus:border-purple-400'
                                }`}
                                aria-label="End time"
                              >
                                <option value="">open</option>
                                {timeOptions.filter(time => time > entry.startTime).map(time => (
                                  <option key={time} value={time}>{time}</option>
                                ))}
                              </select>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => updateEntry(dayIndex, entry.id, 'isPrivate', !entry.isPrivate)}
                                className={`p-1 rounded-lg transition-all duration-200 ${
                                  entry.isPrivate 
                                    ? 'text-slate-500 hover:text-slate-700 hover:bg-slate-100' 
                                    : 'text-purple-400 hover:text-purple-600 hover:bg-purple-50'
                                }`}
                                title={entry.isPrivate ? 'Make public' : 'Make private'}
                                aria-label={entry.isPrivate ? 'Make entry public' : 'Make entry private'}
                              >
                                {entry.isPrivate ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                              <button
                                onClick={() => deleteEntry(dayIndex, entry.id)}
                                className="text-rose-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition-all duration-200"
                                aria-label="Delete entry"
                                title="Delete entry"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={entry.description}
                            onChange={(e) => updateEntry(dayIndex, entry.id, 'description', e.target.value)}
                            placeholder={getPlaceholderText(entry.startTime, entry.endTime)}
                            className={`w-full text-sm border rounded-lg px-3 py-2 bg-white focus:ring-2 transition-all ${
                              hasConflict
                                ? 'border-amber-300 text-amber-700 placeholder-amber-400 focus:ring-amber-200 focus:border-amber-400'
                                : 'border-purple-200 text-purple-700 placeholder-purple-400 focus:ring-purple-200 focus:border-purple-400'
                            }`}
                            aria-label="Entry description"
                          />
                        </div>
                      )
                    })}
                </div>

                <div className="mb-4">
                  <label className="block text-sm text-purple-600 mb-2">Add new entry:</label>
                  <div className="flex gap-2">
                    <select
                      value={getNextAvailableTime(dayEntries)}
                      onChange={(e) => {
                        if (e.target.value) {
                          addEntry(dayIndex, e.target.value)
                        }
                      }}
                      className="flex-1 text-sm border-2 border-dashed border-purple-300 rounded-xl px-3 py-2 bg-purple-50 text-purple-600 hover:border-purple-400 hover:bg-purple-100 transition-all duration-200 focus:ring-2 focus:ring-purple-200 focus:border-purple-400"
                      aria-label="Select time to add entry"
                    >
                    {(() => {
                      const nextAvailable = getNextAvailableTime(dayEntries)
                      const options: JSX.Element[] = []
                      
                      timeOptions.forEach((time) => {
                        if (time === nextAvailable) {
                          options.push(
                            <option 
                              key={`suggested-${time}`} 
                              value={time}
                              className="bg-purple-200 font-medium"
                            >
                              click to select a time and add an entry
                            </option>
                          )
                        }
                        
                        options.push(
                          <option 
                            key={time} 
                            value={time}
                            className={time === nextAvailable ? 'bg-purple-100' : ''}
                          >
                            {time}
                          </option>
                        )
                      })
                      
                      return options
                    })()}
                    </select>
                    <button
                      onClick={() => addEntry(dayIndex, getNextAvailableTime(dayEntries))}
                      className="px-4 py-2 bg-purple-600 text-white rounded-xl hover:bg-purple-700 shadow-md transition-all duration-200 flex items-center gap-2"
                      aria-label="Quick add entry"
                      title="Add entry at suggested time"
                    >
                      <Plus size={18} />
                      <span className="hidden sm:inline">Add</span>
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-10 space-y-4">
          <div className="text-center text-sm text-purple-500 bg-white p-4 rounded-xl shadow-sm border border-purple-200">
            <p className="mb-1">Your schedule is automatically saved to the cloud.</p>
            <p>Access it from any device by signing in with your account.</p>
          </div>
          
          {profile?.username && (
            <div className="text-center bg-white p-4 rounded-xl shadow-sm border border-purple-200">
              <p className="text-sm text-purple-600 mb-2">📅 Share your public schedule:</p>
              <div className="flex items-center justify-center gap-2">
                <code className="text-sm bg-purple-50 px-3 py-1 rounded border text-purple-700">
                  {profile.username.toLowerCase()}.weeklyscheduler.vercel.app
                </code>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`https://${profile.username!.toLowerCase()}.weeklyscheduler.vercel.app`)
                    addToast('Public schedule URL copied!', 'success', 2000)
                  } catch (error) {
                    addToast('Failed to copy URL', 'error')
                  }
                }}
                className="p-1 text-purple-400 hover:text-purple-600 transition-colors"
                title="Copy public URL"
                aria-label="Copy public schedule URL"
              >
                <Copy size={16} />
              </button>
              </div>
              <p className="text-xs text-purple-400 mt-1">Private entries will show as "Busy"</p>
            </div>
          )}
        </div>

        {/* Keyboard Shortcuts Modal */}
        {showKeyboardShortcuts && (
          <div 
            className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
            onClick={() => setShowKeyboardShortcuts(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
          >
            <div 
              className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-purple-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-medium text-purple-800 flex items-center gap-2">
                  <Keyboard size={24} />
                  Keyboard Shortcuts
                </h3>
                <button
                  onClick={() => setShowKeyboardShortcuts(false)}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                  aria-label="Close shortcuts"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between py-2 border-b border-purple-100">
                  <span className="text-purple-700">← →</span>
                  <span className="text-gray-600">Navigate weeks</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-purple-100">
                  <span className="text-purple-700">T</span>
                  <span className="text-gray-600">Jump to current week</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-purple-100">
                  <span className="text-purple-700">Esc</span>
                  <span className="text-gray-600">Close text version</span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-purple-700">?</span>
                  <span className="text-gray-600">Show this help</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default WeeklyScheduler