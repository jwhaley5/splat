import { useEffect, useMemo, useState } from 'react'
import { Platform } from 'nitro-ui-core'
import { Camera, CameraHost } from 'app-camera'
import { Image, ScrollView, ScrollViewContent, TapGestureRecognizer, Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { ImageFactory, ImageLoader } from 'nitro-ui-renderer/hybrids'
import { syncPhotoLibrary, type PhotoRow } from './photoDatabase'

function Button({ title, onPress, secondary = false }: { title: string; onPress: () => void; secondary?: boolean }) {
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = onPress
    return [tap]
  }, [onPress])
  return (
    <View gestureRecognizers={gestures}
      style={{ background: secondary ? '#252c3d' : '#b8e986', cornerRadius: 16 }}
      layout={{ paddingHorizontal: 20, paddingVertical: 16, alignItems: 'center' }}>
      <Text fontWeight="semibold" fontSize={16} color={secondary ? '#ffffff' : '#162013'}>{title}</Text>
    </View>
  )
}

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View layout={{ paddingHorizontal: 20, paddingVertical: 12, flexDirection: 'row', alignItems: 'center' }}>
      <Button title="← Menu" onPress={onBack} secondary />
      <Text color="white" fontWeight="semibold" fontSize={18} layout={{ marginLeft: 20 }}>{title}</Text>
    </View>
  )
}

function CameraScreen({ camera, onBack }: { camera: Camera; onBack: () => void }) {
  const [status, setStatus] = useState('Starting camera…')
  useEffect(() => {
    camera.onStatusChange = (message) => {
      setStatus(message)
      if (message.startsWith('Photo saved')) {
        try {
          syncPhotoLibrary(camera.listPhotos()).catch((error) => {
            setStatus(`Photo saved, but the library could not update: ${String(error)}`)
          })
        } catch (error) { setStatus(`Photo saved, but the library could not update: ${String(error)}`) }
      }
    }
    return () => { camera.onStatusChange = undefined }
  }, [camera])
  return (
    <View layout={{ flex: 1 }}>
      <Header title="Capture" onBack={onBack} />
      <CameraHost camera={camera} layout={{ flex: 1 }} />
      <View layout={{ paddingHorizontal: 24, paddingVertical: 14 }}>
        <Text color="#b6bfd0" fontSize={14} layout={{ marginBottom: 12 }}>{status}</Text>
        <Button title="Take photo" onPress={() => camera.capture()} />
      </View>
    </View>
  )
}

function PhotoTile({ camera, photo, index, onError }: { camera: Camera; photo: PhotoRow; index: number; onError: (message: string) => void }) {
  const [failed, setFailed] = useState(false)
  const image = useMemo(() => new ImageLoader(async () => {
    try {
      const original = await ImageFactory.loadFromFileAsync(camera.photoPath(photo.filename))
      const scale = Math.min(1, 400 / Math.max(original.width, original.height))
      return scale < 1 ? await original.resizeAsync(Math.max(1, Math.round(original.width * scale)), Math.max(1, Math.round(original.height * scale))) : original
    } catch (error) {
      setFailed(true)
      throw error
    }
  }, { allowCaching: false }), [camera, photo.filename])
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = () => {
      try { camera.openPhoto(photo.filename) } catch (error) { onError(String(error)) }
    }
    return [tap]
  }, [camera, photo.filename, onError])
  return (
    <View gestureRecognizers={gestures} style={{ background: '#252c3d', cornerRadius: 12 }}
      layout={{ width: '48%', marginBottom: 14, overflow: 'hidden' }}>
      {failed ? <View layout={{ height: 160, justifyContent: 'center', alignItems: 'center' }}><Text color="#b6bfd0">Preview unavailable</Text></View> :
        <Image image={image} resizeMode="cover" layout={{ width: '100%', height: 160 }} />}
      <Text color="white" fontSize={14} layout={{ padding: 12 }}>{`Photo ${index}`}</Text>
    </View>
  )
}

function PhotosScreen({ camera, onBack }: { camera: Camera; onBack: () => void }) {
  const [photos, setPhotos] = useState<PhotoRow[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [limit, setLimit] = useState(12)
  useEffect(() => {
    let active = true
    try {
      const files = camera.listPhotos()
      syncPhotoLibrary(files).then((items) => {
        if (active) { setPhotos(items); setLoading(false) }
      }).catch((e) => {
        if (active) {
          setPhotos(files.map((file) => ({ filename: file, file_created_at: null, indexed_at: '' })))
          setError(`Library database unavailable: ${String(e)}`)
          setLoading(false)
        }
      })
    } catch (e) { setError(String(e)); setLoading(false) }
    return () => { active = false }
  }, [camera])
  return (
    <View layout={{ flex: 1 }}>
      <Header title="Your photos" onBack={onBack} />
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingHorizontal: 24 }}>
        <Text color="#b6bfd0" fontSize={15} layout={{ marginBottom: 18 }}>
          Open a photo to view it or share it using the iOS share button.
        </Text>
        {error ? <Text color="#ffb4a8">{error}</Text> : null}
        {loading ? <Text color="#b6bfd0">Loading photos…</Text> : null}
        {!loading && !error && photos.length === 0 ? <Text color="#b6bfd0">No photos yet. Open the camera to take one.</Text> : null}
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {photos.slice(0, limit).map((photo, index) => (
            <PhotoTile key={photo.filename} camera={camera} photo={photo} index={photos.length - index} onError={setError} />
          ))}
        </View>
        {photos.length > limit ? <View layout={{ marginBottom: 20 }}><Button title="Show more" secondary onPress={() => setLimit((value) => value + 12)} /></View> : null}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}

export function App() {
  const [screen, setScreen] = useState<'menu' | 'camera' | 'photos'>('menu')
  const camera = useMemo(() => Platform.OS === 'ios' ? new Camera() : undefined, [])
  const insets = useSafeAreaInsets()
  return (
    <View style={{ background: '#10141f' }} layout={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {screen === 'camera' && camera ? <CameraScreen camera={camera} onBack={() => setScreen('menu')} /> :
        screen === 'photos' && camera ? <PhotosScreen camera={camera} onBack={() => setScreen('menu')} /> : (
          <View layout={{ flex: 1, paddingHorizontal: 24, justifyContent: 'center' }}>
            <Text color="#b8e986" fontSize={14} fontWeight="bold">SPLAT STUDIO</Text>
            <Text color="white" fontSize={34} fontWeight="bold" layout={{ marginTop: 12 }}>Capture your world.</Text>
            <Text color="#b6bfd0" fontSize={16} lineHeight={24} layout={{ marginTop: 14, marginBottom: 32 }}>
              Take a series of photos as you move around your subject.
            </Text>
            {camera ? <>
              <Button title="Open camera" onPress={() => setScreen('camera')} />
              <View layout={{ marginTop: 12 }}><Button title="Your photos" secondary onPress={() => setScreen('photos')} /></View>
            </> : <Text color="#b6bfd0">Camera capture is currently available on iOS.</Text>}
            <Text color="#8791a4" fontSize={13} layout={{ marginTop: 18 }}>
              Photos stay on this device. Splat creation is coming later.
            </Text>
          </View>
        )}
    </View>
  )
}
