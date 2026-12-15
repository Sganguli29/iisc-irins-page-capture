javascript:(()=>{const clean=s=>s.trim().replace(/\s+/g," ").toLowerCase();const tiles=[...document.querySelectorAll("form.dept-card-form")];
    let filename;if(tiles.length){const ids={};
    for(const tile of tiles){const name=tile.querySelector('[name="department_name"]')?.value;
        const id=tile.querySelector('[name="department_id"]')?.value;
        if(!name||!id){alert("A department tile is missing its name or ID.");
            return;
        }
        ids[clean(name)]=id;
    }
    sessionStorage.setItem("irinsDepartmentIds",JSON.stringify(ids));
    filename="home.html";
}
else{const heading=document.querySelector("h1")?.textContent||"";
    const name=clean(heading.replace(/\s*[-–—]\s*IRINS\s*$/i,""));
    const ids=JSON.parse(sessionStorage.getItem("irinsDepartmentIds")||"{}");if(!Object.keys(ids).length){alert("First click this bookmark on the IRINS home page, then open a department in the same tab.");
        return;
    }
    if(!ids[name]){alert("Could not match this heading to a department: "+heading);
        return;
    }
    if(!document.querySelector("div.fac-card")){alert("No faculty cards found. Check that the department has loaded.");return;}filename=ids[name]+"-"+name.replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+".html";}const url=URL.createObjectURL(new Blob(["<!DOCTYPE html>\n",document.documentElement.outerHTML],{type:"text/html;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);})()