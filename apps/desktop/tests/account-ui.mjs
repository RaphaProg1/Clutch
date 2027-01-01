// Isolated UI contract tests. HTTP and native storage are fixtures, never real accounts.
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {loadEnv} from 'vite'
const authUrl=loadEnv('development',process.cwd(),'VITE_').VITE_SUPABASE_URL
if(!authUrl)throw Error('VITE_SUPABASE_URL is required for the isolated UI test')
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','1420'],{cwd:process.cwd(),stdio:'ignore',windowsHide:true})
let browser
try{
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:1420')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 browser=await chromium.launch({channel:'msedge',headless:true})
 const page=await browser.newPage()
 page.on('pageerror',error=>console.error('PAGE ERROR',error.message))
 page.on('requestfailed',request=>console.error('REQUEST FAILED',request.url(),request.failure()?.errorText))
 let sends=0,fail=false
 await page.route(`${authUrl}/**`,async route=>{
  assert.match(route.request().url(),/\/auth\/v1\/(signup|resend|recover|verify)/)
  sends++
  await route.fulfill({status:fail?429:200,contentType:'application/json',body:JSON.stringify(fail?{code:'over_email_send_rate_limit',msg:'Rate limited'}:{user:{id:'11111111-1111-4111-8111-111111111111',identities:[]},session:null})})
 })
 await page.addInitScript(()=>{
 const storage={}
 window.__TEST_OPEN_AUTH=[]
 window.__TAURI_INTERNALS__={transformCallback:()=>1,unregisterCallback:()=>{},invoke:async(cmd,args={})=>{
 if(cmd==='auth_read')return storage[args.key]??null
 if(cmd==='auth_write'){storage[args.key]=args.value;return}
 if(cmd==='snapshot')return {game:{running:false,windows:[]},cpu:null,memory:null,disk:null,config:{folder:'test',height:720,fps:30,mbps:6,quota:50,cpu:false},checking:false,encoder:'libx264',active:null,paused:false,scanning:null,version:1,notice:null}
 if(cmd==='history')return []
 if(cmd==='practice_history')return []
 if(cmd==='challenge_history')return []
 if(cmd==='plugin:deep-link|get_current'){const callback=localStorage.getItem('clutch-ui-test-callback');return callback?[callback]:null}
 if(cmd==='open_auth'){window.__TEST_OPEN_AUTH.push(args.url);return}
 return null
 }}
 window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener:()=>{}}
 })
 await page.goto('http://127.0.0.1:1420')
 await page.getByRole('heading',{name:/Seu próximo nível começa aqui/}).waitFor()
 await page.getByRole('button',{name:'Continuar com Google'}).click()
 await page.waitForFunction(()=>window.__TEST_OPEN_AUTH.length===1)
 await page.getByRole('button',{name:'Continuar com Discord'}).click()
 await page.waitForFunction(()=>window.__TEST_OPEN_AUTH.length===2)
 assert.deepEqual(await page.evaluate(()=>window.__TEST_OPEN_AUTH.map(url=>new URL(url).searchParams.get('provider'))),['google','discord'])
 await page.getByLabel('Endereço de e-mail').fill('fixture@example.invalid')
 await page.getByRole('button',{name:'Criar conta',exact:true}).first().click()
 await page.getByLabel('Senha',{exact:true}).fill('Test-only-password-123!')
 await page.locator('button.primary').click()
 const pt="Verifique sua caixa de entrada. O e-mail do CLUTCH pode chegar à pasta de spam ou lixo eletrônico. Caso isso aconteça, marque-o como 'Não é spam'."
 await page.getByText(pt,{exact:true}).waitFor()
 assert.equal(sends,1)
 assert(await page.getByRole('button',{name:/Reenviar em/}).isDisabled())
 await page.getByLabel('Endereço de e-mail').fill('corrected@example.invalid')
 assert(await page.getByRole('button',{name:/Reenviar em/}).isDisabled())
 assert.equal(await page.getByText(pt,{exact:true}).count(),0)
 await page.getByLabel('Idioma / Language').selectOption('en')
 await page.evaluate(()=>localStorage.setItem('clutch-mail-until','0'))
 await page.reload()
 await page.getByRole('heading',{name:/Your next level starts here/}).waitFor()
 await page.getByRole('button',{name:'Forgot password'}).click()
 await page.getByLabel('Email address').fill('fixture@example.invalid')
 await page.getByRole('button',{name:'Send code',exact:true}).click()
 await page.getByText("Check your inbox. Emails from CLUTCH may land in your spam or junk folder. If this happens, mark the email as 'Not spam'.",{exact:true}).waitFor()
 assert.equal(sends,2)
 fail=true
 await page.evaluate(()=>localStorage.setItem('clutch-mail-until','0'))
 await page.reload()
 await page.getByRole('heading',{name:/Your next level starts here/}).waitFor()
 await page.getByRole('button',{name:'Forgot password'}).click()
 await page.getByLabel('Email address').fill('fixture@example.invalid')
 await page.getByRole('button',{name:'Send code',exact:true}).click()
 await page.getByRole('alert').waitFor()
 assert.equal(await page.getByText("Check your inbox. Emails from CLUTCH may land in your spam or junk folder. If this happens, mark the email as 'Not spam'.",{exact:true}).count(),0)
 assert.equal(await page.getByRole('button',{name:/Resend in/}).count(),0)
 assert.equal(sends,3)
 await page.getByRole('button',{name:'Continue as guest'}).click()
 await page.getByRole('button',{name:'Overview'}).waitFor()
 await page.reload()
 await page.getByRole('button',{name:'Overview'}).waitFor()
 await page.getByRole('button',{name:'3D training'}).click()
 await page.getByRole('heading',{name:'3D training'}).waitFor()
 await page.getByLabel('Exercise').selectOption('movement')
 await page.getByRole('button',{name:'Start',exact:true}).click()
 await page.locator('canvas').waitFor()
 await page.getByRole('button',{name:'Cancel',exact:true}).click()
 await page.getByRole('button',{name:'Account',exact:true}).click()
 await page.getByRole('heading',{name:'Guest mode'}).waitFor()
 await page.getByRole('button',{name:'Sign in or create account'}).click()
 await page.getByRole('heading',{name:/Your next level starts here/}).waitFor()
 await page.evaluate(()=>{localStorage.removeItem('clutch-entry');localStorage.setItem('clutch-ui-test-callback','clutch://auth/callback?error=access_denied')})
 await page.reload()
 await page.getByRole('alert').getByText('Authorization was cancelled or denied by the provider.').waitFor()
 console.log('PASS UI fixture: onboarding/OAuth dispatch, email notices and cooldown, guest persistence, 3D movement WebGL canvas and cancellation. No real login or gameplay.')
}finally{await browser?.close();server.kill()}
