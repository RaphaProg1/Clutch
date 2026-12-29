# Isolated test. Only the handle of this process's blank test pattern can be targeted.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
$form=[Windows.Forms.Form]::new()
$form.Text="CLUTCH | WGC test pattern"
$form.ClientSize=[Drawing.Size]::new(640,360)
$form.BackColor='White'
$form.Show()
$dir=Join-Path $PSScriptRoot '..\local'
[IO.Directory]::CreateDirectory($dir) | Out-Null
$path=Join-Path $dir ("test-"+[Guid]::NewGuid().ToString()+".mp4")
$source="gfxcapture=hwnd=$($form.Handle.ToInt64()):display_border=1:capture_cursor=0:max_framerate=30:width=1280:height=720:resize_mode=scale_aspect"
try {
$p=Start-Process ffmpeg.exe -WindowStyle Hidden -PassThru -RedirectStandardError "$dir\wgc.log" -ArgumentList @('-hide_banner','-filter_complex',$source,'-an','-c:v','h264_nvenc','-b:v','6M','-g','30','-movflags','+frag_keyframe+empty_moov+default_base_moof','-t','4','-n',('"{0}"' -f $path))
for($i=0;$i -lt 220 -and !$p.HasExited;$i++){
 if ($i -eq 55){$form.BackColor='Black'}
 if ($i -eq 105){$form.BackColor='Red'}
 $form.Invalidate()
 [Windows.Forms.Application]::DoEvents()
 Start-Sleep -Milliseconds 32
}
if(!$p.HasExited){$p.Kill()}
Get-Content "$dir\wgc.log" -Tail 16
if($p.ExitCode -ne 0){throw 'WGC failed'}
ffprobe -v error -show_entries stream=width,height,codec_name,duration $path
}finally{$form.Close()}