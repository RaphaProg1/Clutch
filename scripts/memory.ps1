param([int]$Samples=10)
# Only this application's process tree. No game telemetry.
$ErrorActionPreference='Stop'
for($i=0;$i -lt $Samples;$i++){
 $processes=Get-CimInstance Win32_Process -Property Name,ProcessId,ParentProcessId
 $ids=@(($processes | Where-Object Name -eq 'CLUTCH.exe').ProcessId)
 if(!$ids[0]){throw 'Start CLUTCH first'}
 1..5 | ForEach-Object {
   $children=$processes | Where-Object {$ids -contains $_.ParentProcessId}
   $ids=@($ids+$children.ProcessId | Where-Object {$_} | Sort-Object -Unique)
 }
 $members=Get-Process -Id $ids -ErrorAction SilentlyContinue
 [PSCustomObject]@{
   At=Get-Date -Format o
   Processes=$members.Count
   PrivateMB=[math]::Round(($members|Measure-Object PrivateMemorySize64 -Sum).Sum/1000000,1)
   WorkingSetMB=[math]::Round(($members|Measure-Object WorkingSet64 -Sum).Sum/1000000,1)
 }
 if($i+1 -lt $Samples){Start-Sleep -Seconds 1}
}
